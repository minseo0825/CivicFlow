// 현재 DB 전체(구조 + 데이터)를 로컬 SQL 파일로 백업하고 검증하는 스크립트
// 사용: node scripts/dbBackup.js            -> 백업 후 자동 검증
//       node scripts/dbBackup.js --verify 파일경로 -> 기존 백업 파일 검증
// 접속 정보는 backend/.env 에서만 읽고 어디에도 출력하지 않는다.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mysql = require('mysql2/promise');

const BACKUP_DIR = path.join(__dirname, '..', '..', 'backups');
const quoteId = (name) => `\`${String(name).replace(/`/g, '``')}\``;

// DB 연결 (날짜·큰 숫자는 문자열로 받아 값이 변하지 않게 한다)
const connect = () => mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: parseInt(process.env.DB_PORT, 10) || 3306,
  charset: 'utf8mb4',
  dateStrings: true,
  supportBigNumbers: true,
  bigNumberStrings: true,
});

const stamp = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

const writeLine = (stream, text) => new Promise((resolve, reject) => {
  stream.write(`${text}\n`, (err) => (err ? reject(err) : resolve()));
});

// 전체 백업: 일관된 시점의 스냅샷으로 모든 테이블의 구조와 데이터를 기록한다
async function backup() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const conn = await connect();
  const file = path.join(BACKUP_DIR, `railway-${stamp()}.dump.sql`);
  const stream = fs.createWriteStream(file, { flags: 'wx' });
  const counts = {};
  try {
    await conn.query('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conn.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    const [[meta]] = await conn.query('SELECT DATABASE() AS db, VERSION() AS version');
    const [objects] = await conn.query(
      'SELECT TABLE_NAME AS name, TABLE_TYPE AS type FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME'
    );
    const tables = objects.filter((o) => o.type === 'BASE TABLE').map((o) => o.name);
    const views = objects.filter((o) => o.type !== 'BASE TABLE').map((o) => o.name);
    const [[extra]] = await conn.query(
      `SELECT (SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE()) AS triggers,
              (SELECT COUNT(*) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = DATABASE()) AS routines,
              (SELECT COUNT(*) FROM information_schema.EVENTS WHERE EVENT_SCHEMA = DATABASE()) AS events`
    );

    await writeLine(stream, '-- CivicFlow DB backup (구조 + 데이터)');
    await writeLine(stream, `-- Database: ${meta.db} | MySQL ${meta.version} | ${new Date().toISOString()}`);
    await writeLine(stream, `-- Tables: ${tables.length}`);
    await writeLine(stream, 'SET NAMES utf8mb4;');
    await writeLine(stream, 'SET FOREIGN_KEY_CHECKS=0;');
    await writeLine(stream, "SET SQL_MODE='NO_AUTO_VALUE_ON_ZERO';");
    await writeLine(stream, '');

    for (const table of tables) {
      const [[create]] = await conn.query(`SHOW CREATE TABLE ${quoteId(table)}`);
      const [rows, fields] = await conn.query(`SELECT * FROM ${quoteId(table)}`);
      counts[table] = rows.length;

      await writeLine(stream, `-- ---- table: ${table}`);
      await writeLine(stream, `DROP TABLE IF EXISTS ${quoteId(table)};`);
      await writeLine(stream, `${create['Create Table']};`);
      if (rows.length > 0) {
        const cols = fields.map((f) => quoteId(f.name)).join(', ');
        // 한 줄에 한 행: 문자열 안의 줄바꿈은 escape 되므로 행 수를 정확히 셀 수 있다
        for (let i = 0; i < rows.length; i += 200) {
          const chunk = rows.slice(i, i + 200);
          await writeLine(stream, `INSERT INTO ${quoteId(table)} (${cols}) VALUES`);
          const lines = chunk.map((row, idx) => {
            const values = fields.map((f) => conn.escape(row[f.name])).join(', ');
            return `(${values})${idx === chunk.length - 1 ? ';' : ','}`;
          });
          for (const line of lines) await writeLine(stream, line);
        }
      }
      await writeLine(stream, `-- rows: ${table}=${rows.length}`);
      await writeLine(stream, '');
    }

    await writeLine(stream, 'SET FOREIGN_KEY_CHECKS=1;');
    await writeLine(stream, '-- Dump completed');
    await conn.query('COMMIT');
    await new Promise((resolve) => stream.end(resolve));

    console.log(`백업 파일: ${file}`);
    console.log(`DB 이름: ${meta.db} | 테이블 ${tables.length}개 | 뷰 ${views.length}개 | 트리거 ${extra.triggers}개 | 루틴 ${extra.routines}개 | 이벤트 ${extra.events}개`);
    if (views.length || extra.triggers || extra.routines || extra.events) {
      console.log('주의: 뷰·트리거·루틴·이벤트는 이 백업에 포함되지 않습니다. (테이블 구조와 데이터만 백업)');
    }
    return file;
  } catch (err) {
    stream.destroy();
    if (fs.existsSync(file)) fs.unlinkSync(file);
    throw err;
  } finally {
    await conn.end();
  }
}

// 검증: 파일 완결 여부, 테이블 구조·행 수를 기록값 및 현재 DB 와 대조한다
async function verify(file) {
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');
  const problems = [];
  const stat = fs.statSync(file);
  if (stat.size === 0) problems.push('파일이 비어 있습니다.');
  if (!text.includes('-- Dump completed')) problems.push('완료 표시(-- Dump completed)가 없습니다. 백업이 중간에 끊겼을 수 있습니다.');

  const parsed = {};
  let current = null;
  lines.forEach((line) => {
    const t = line.match(/^-- ---- table: (.+)$/);
    if (t) { current = t[1]; parsed[current] = { create: false, rows: 0, recorded: null }; return; }
    if (!current) return;
    if (line.startsWith('CREATE TABLE')) parsed[current].create = true;
    if (line.startsWith('(')) parsed[current].rows += 1;
    const r = line.match(/^-- rows: (.+)=(\d+)$/);
    if (r && r[1] === current) parsed[current].recorded = Number(r[2]);
  });

  const conn = await connect();
  const live = {};
  try {
    const [objects] = await conn.query("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'");
    for (const { name } of objects) {
      const [[c]] = await conn.query(`SELECT COUNT(*) AS n FROM ${quoteId(name)}`);
      live[name] = Number(c.n);
    }
  } finally {
    await conn.end();
  }

  const names = [...new Set([...Object.keys(parsed), ...Object.keys(live)])].sort();
  const report = names.map((name) => {
    const p = parsed[name];
    const ok = !!p && p.create && p.rows === p.recorded && p.rows === live[name];
    if (!p) problems.push(`테이블 ${name} 이(가) 백업 파일에 없습니다.`);
    else if (!p.create) problems.push(`테이블 ${name} 의 CREATE TABLE 이 없습니다.`);
    else if (p.rows !== p.recorded) problems.push(`테이블 ${name}: 파일 안 행 수(${p.rows})가 기록값(${p.recorded})과 다릅니다.`);
    else if (p.rows !== live[name]) problems.push(`테이블 ${name}: 백업 행 수(${p.rows})가 현재 DB(${live[name]})와 다릅니다. (백업 후 데이터가 바뀌었을 수 있음)`);
    return { 테이블: name, 구조: p && p.create ? 'O' : 'X', 백업행수: p ? p.rows : '-', 현재DB행수: live[name] ?? '-', 일치: ok ? 'O' : 'X' };
  });
  console.table(report);

  const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  fs.writeFileSync(`${file}.sha256`, `${hash}  ${path.basename(file)}\n`);
  console.log(`파일 크기: ${(stat.size / 1024).toFixed(1)} KB | SHA-256: ${hash}`);
  if (problems.length) {
    console.log('검증 결과: 실패');
    problems.forEach((p) => console.log(` - ${p}`));
    return false;
  }
  console.log('검증 결과: 성공 (모든 테이블의 구조와 행 수가 현재 DB와 일치)');
  return true;
}

(async () => {
  const args = process.argv.slice(2);
  if (args[0] === '--verify') {
    if (!args[1]) throw new Error('검증할 파일 경로를 입력하세요.');
    process.exit((await verify(path.resolve(args[1]))) ? 0 : 1);
  }
  const file = await backup();
  process.exit((await verify(file)) ? 0 : 1);
})().catch((err) => {
  // 접속 정보가 노출되지 않도록 오류 코드만 출력한다
  console.error('백업 실패:', err.code || err.name || '알 수 없는 오류');
  process.exit(1);
});
