const db = require('../config/db');
const { getUserDeptId, getDeptOfficers, normalizeIds } = require('../services/deptAccess');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = ['working', 'trip', 'leave'];
const MAX_DAYS = 92;
const MAX_ROWS = 2000;

// 날짜 문자열(YYYY-MM-DD) 검증
const isValidDate = (value) => typeof value === 'string' && DATE_RE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

// 시작일~종료일(포함)을 날짜 문자열 배열로 펼친다
const expandDates = (start, end) => {
  const dates = [];
  const last = Date.parse(`${end}T00:00:00Z`);
  for (let t = Date.parse(`${start}T00:00:00Z`); t <= last; t += 86400000) {
    dates.push(new Date(t).toISOString().slice(0, 10));
  }
  return dates;
};

// 기간·대상 공통 검증: 같은 부서 담당자와 날짜 범위를 확인하고 { deptId, userIds, dates } 를 돌려준다
const resolveTargets = async (req, { userIds, start, end }) => {
  if (!isValidDate(start) || !isValidDate(end)) return { error: '날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)' };
  if (end < start) return { error: '종료일은 시작일 이후여야 합니다.' };
  const dates = expandDates(start, end);
  if (dates.length > MAX_DAYS) return { error: `근무 상태는 한 번에 최대 ${MAX_DAYS}일까지 등록할 수 있습니다.` };
  const ids = normalizeIds(userIds);
  if (!ids || ids.length === 0) return { error: '대상 담당자를 선택해주세요.' };
  if (ids.length * dates.length > MAX_ROWS) return { error: '한 번에 처리할 수 있는 범위를 초과했습니다.' };
  const deptId = await getUserDeptId(req.user.id);
  if (!deptId) return { error: '소속 부서가 없습니다.' };
  const officers = await getDeptOfficers(deptId, ids);
  if (officers.length !== ids.length) return { error: '소속 부서의 담당자만 선택할 수 있습니다.', status: 403 };
  return { deptId, userIds: ids, dates };
};

// 선택한 날짜의 부서원 근무 현황 조회 (부서 관리자의 소속 부서 담당자만)
const getWorkStatus = async (req, res) => {
  const { date } = req.query;
  if (!isValidDate(date)) return res.status(400).json({ message: '날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)' });
  try {
    const deptId = await getUserDeptId(req.user.id);
    if (!deptId) return res.status(400).json({ message: '소속 부서가 없습니다.' });
    const [rows] = await db.query(
      `SELECT u.id, u.username, u.email, u.profile_image_url, r.status, r.memo
       FROM users u
       LEFT JOIN work_status_records r ON r.user_id = u.id AND r.status_date = ?
       WHERE u.role = 'OFFICER' AND u.department_id = ?
       ORDER BY u.id`,
      [date, deptId]
    );
    const counts = { working: 0, trip: 0, leave: 0, unregistered: 0 };
    rows.forEach((r) => { counts[r.status || 'unregistered'] += 1; });
    res.json({ date, department_id: deptId, counts, officers: rows });
  } catch (err) {
    res.status(500).json({ message: '근무 현황 조회 실패', error: err.message });
  }
};

// 근무 상태 등록·수정 (하루 또는 기간, 이미 등록된 날짜는 덮어쓴다)
const saveWorkStatus = async (req, res) => {
  const { user_ids, start_date, end_date, status, memo } = req.body;
  if (!STATUSES.includes(status)) return res.status(400).json({ message: '근무 상태가 올바르지 않습니다.' });
  const memoText = typeof memo === 'string' ? memo.trim().slice(0, 255) : '';
  let conn;
  try {
    const target = await resolveTargets(req, { userIds: user_ids, start: start_date, end: end_date || start_date });
    if (target.error) return res.status(target.status || 400).json({ message: target.error });

    const values = [];
    target.userIds.forEach((uid) => target.dates.forEach((d) => values.push([uid, d, status, memoText || null, req.user.id])));

    conn = await db.getConnection();
    await conn.beginTransaction();
    await conn.query(
      `INSERT INTO work_status_records (user_id, status_date, status, memo, created_by) VALUES ?
       ON DUPLICATE KEY UPDATE status = VALUES(status), memo = VALUES(memo), created_by = VALUES(created_by)`,
      [values]
    );
    await conn.commit();
    res.json({ message: '근무 상태가 저장되었습니다.', data: { users: target.userIds.length, days: target.dates.length } });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    res.status(500).json({ message: '근무 상태 저장 실패', error: err.message });
  } finally {
    if (conn) conn.release();
  }
};

// 근무 상태 삭제 (해당 기간을 '미등록'으로 되돌린다)
const clearWorkStatus = async (req, res) => {
  const { user_ids, start_date, end_date } = req.query;
  try {
    const userIds = typeof user_ids === 'string' ? user_ids.split(',').map(Number) : null;
    const target = await resolveTargets(req, { userIds, start: start_date, end: end_date || start_date });
    if (target.error) return res.status(target.status || 400).json({ message: target.error });
    const [result] = await db.query(
      'DELETE FROM work_status_records WHERE user_id IN (?) AND status_date BETWEEN ? AND ?',
      [target.userIds, start_date, end_date || start_date]
    );
    res.json({ message: '근무 상태가 삭제되었습니다.', data: { deleted: result.affectedRows } });
  } catch (err) {
    res.status(500).json({ message: '근무 상태 삭제 실패', error: err.message });
  }
};

module.exports = { getWorkStatus, saveWorkStatus, clearWorkStatus };
