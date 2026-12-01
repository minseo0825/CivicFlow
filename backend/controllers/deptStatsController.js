const db = require('../config/db');
const { getUserDeptId } = require('../services/deptAccess');
const stats = require('../services/deptStatsService');
const { buildXlsx } = require('../services/xlsxWriter');
const ai = require('../services/deptStatsAi');

const AI_COOLDOWN_MS = 15000;
const lastAiCall = new Map();

// 부서 관리자의 소속 부서 확인 (부서가 없으면 응답을 보내고 null)
const requireDept = async (userId, res) => {
  const deptId = await getUserDeptId(userId);
  if (!deptId) {
    res.status(400).json({ message: '소속 부서가 지정되지 않은 계정은 부서 통계를 볼 수 없습니다.' });
    return null;
  }
  const [[dept]] = await db.query('SELECT dept_name FROM departments WHERE id = ?', [deptId]);
  return { deptId, deptName: dept ? dept.dept_name : '' };
};

// 부서 민원 전체와 처리 완료 시각 조회: 확정 부서 > 배정된 담당자의 부서 > AI 추천 부서명 순으로 소속을 판정한다
const loadDeptRows = async ({ deptId, deptName }) => {
  const [rows] = await db.query(
    `SELECT c.id, c.title, c.status, c.ai_category, c.created_at, c.assigned_to, a.username AS assignee_name,
            (SELECT MIN(ph.changed_at) FROM process_history ph
              WHERE ph.complaint_id = c.id AND ph.next_status = 'COMPLETED') AS completed_at
     FROM complaints c
     LEFT JOIN users a ON a.id = c.assigned_to
     WHERE (CASE
              WHEN c.department_id IS NOT NULL THEN c.department_id = ?
              WHEN a.department_id IS NOT NULL THEN a.department_id = ?
              ELSE c.ai_department = ?
            END)`,
    [deptId, deptId, deptName]
  );
  return rows;
};

// 소속 부서의 민원 담당자 목록
const loadOfficers = async (deptId) => {
  const [rows] = await db.query(
    `SELECT id, username, email, profile_image_url FROM users WHERE role = 'OFFICER' AND department_id = ? ORDER BY id`,
    [deptId]
  );
  return rows;
};

// 쿼리의 조회 기간·집계 단위 검증
const parseQuery = (query, res) => {
  const built = stats.buildRange(query.start, query.end);
  if (built.error) { res.status(400).json({ message: built.error }); return null; }
  const g = stats.resolveGranularity(query.granularity, built.range.days);
  if (g.error) { res.status(400).json({ message: g.error }); return null; }
  return { ...built, granularity: g.granularity };
};

const computeOverview = async (userId, rawQuery, res) => {
  const dept = await requireDept(userId, res);
  if (!dept) return null;
  const query = parseQuery(rawQuery, res);
  if (!query) return null;
  const [rows, officers] = await Promise.all([loadDeptRows(dept), loadOfficers(dept.deptId)]);
  const overview = stats.buildOverview({ rows, officers, range: query.range, prevRange: query.prevRange, granularity: query.granularity, nowMs: Date.now() });
  return { overview, rows, officers, dept };
};

// 부서 통계 전체 묶음 조회
const getDeptOverview = async (req, res) => {
  try {
    const result = await computeOverview(req.user.id, req.query, res);
    if (!result) return;
    res.json({ ...result.overview, department: { id: result.dept.deptId, name: result.dept.deptName } });
  } catch (err) {
    res.status(500).json({ message: '부서 통계 조회 실패', error: err.message });
  }
};

// 담당자 한 명의 상세 (같은 부서 담당자만)
const getDeptOfficerDetail = async (req, res) => {
  try {
    const dept = await requireDept(req.user.id, res);
    if (!dept) return;
    const query = parseQuery(req.query, res);
    if (!query) return;
    const officerId = Number(req.params.id);
    if (!Number.isInteger(officerId) || officerId <= 0) return res.status(400).json({ message: '잘못된 담당자 번호입니다.' });
    const [[officer]] = await db.query(
      `SELECT id, username, email, profile_image_url FROM users WHERE id = ? AND role = 'OFFICER' AND department_id = ?`,
      [officerId, dept.deptId]
    );
    if (!officer) return res.status(403).json({ message: '소속 부서 담당자만 조회할 수 있습니다.' });
    const rows = await loadDeptRows(dept);
    res.json(stats.buildOfficerDetail({ rows, officer, range: query.range, nowMs: Date.now() }));
  } catch (err) {
    res.status(500).json({ message: '담당자 상세 조회 실패', error: err.message });
  }
};

// ── Excel ──
const NO_DATA = '데이터 없음';
const pad = (n) => String(n).padStart(2, '0');
const fmtKst = (value) => {
  if (!value) return '';
  const d = new Date(new Date(value).getTime() + 9 * 3600000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};
const STATUS_LABEL = { SUBMITTED: '접수', ASSIGNED: '배정완료', PROCESSING: '처리 중', COMPLETED: '처리 완료', REJECTED: '반려' };
const hours = (ms) => (ms === null || ms === undefined ? NO_DATA : { v: Math.round((ms / 3600000) * 10) / 10, s: 'decimal' });
const percentCell = (v) => (v === null || v === undefined ? NO_DATA : { v, s: 'percent' });
const intCell = (v) => ({ v, s: 'int' });
const head = (...labels) => labels.map((v) => ({ v, s: 'header' }));

const buildExportSheets = ({ overview, rows, officers, dept }) => {
  const cur = overview.summary.current;
  const prev = overview.summary.previous;
  const diffNum = (a, b) => (a === null || b === null ? NO_DATA : { v: a - b, s: 'int' });
  const diffPoint = (a, b) => (a === null || b === null ? NO_DATA : { v: Math.round((a - b) * 1000) / 10, s: 'decimal' });
  const diffRel = (a, b) => (a === null || !b ? NO_DATA : { v: Math.round(((a - b) / b) * 1000) / 10, s: 'decimal' });
  const label = (v) => ({ v, s: 'label' });

  const summary = {
    name: '요약',
    widths: [26, 18, 18, 22, 60],
    rows: [
      [{ v: `${dept.deptName || '부서'} 민원 통계`, s: 'title' }],
      [],
      [label('조회 기간'), `${overview.range.start} ~ ${overview.range.end} (${overview.range.days}일)`],
      [label('비교 기간(이전 동일 기간)'), `${overview.prevRange.start} ~ ${overview.prevRange.end}`],
      [label('생성 시각(한국 시간)'), fmtKst(new Date())],
      [],
      head('지표', '현재 기간', '이전 기간', '증감', '계산 기준'),
      [label('총 접수 민원(건)'), intCell(cur.total), intCell(prev.total), diffNum(cur.total, prev.total), { v: '조회 기간에 접수된 부서 민원 건수 (증감: 건수 차이)', s: 'note' }],
      [label('처리 완료(건)'), intCell(cur.completed), intCell(prev.completed), diffNum(cur.completed, prev.completed), { v: '접수 민원 중 현재 처리 완료 상태인 건수', s: 'note' }],
      [label('민원 처리율'), percentCell(cur.completionRate), percentCell(prev.completionRate), diffPoint(cur.completionRate, prev.completionRate), { v: '처리 완료 ÷ 총 접수 (증감: %p)', s: 'note' }],
      [label('평균 처리 기간(시간)'), hours(cur.avgDurationMs), hours(prev.avgDurationMs), diffRel(cur.avgDurationMs, prev.avgDurationMs), { v: '완료 처리 시각이 기록된 민원의 접수~완료 평균 (증감: %)', s: 'note' }],
      [label(`기한 준수율(접수 후 ${overview.dueDays}일)`), percentCell(cur.onTimeRate), percentCell(prev.onTimeRate), diffPoint(cur.onTimeRate, prev.onTimeRate), { v: `접수 후 ${overview.dueDays}일 이내 완료 ÷ 완료 시각이 있는 완료 민원 (증감: %p)`, s: 'note' }],
      [label('미처리 민원(건)'), intCell(cur.open), intCell(prev.open), diffNum(cur.open, prev.open), { v: '접수·배정완료·처리 중 상태의 민원', s: 'note' }],
      [label('기한 초과 민원(건)'), intCell(cur.overdue), intCell(prev.overdue), diffNum(cur.overdue, prev.overdue), { v: `미처리 민원 중 접수 후 ${overview.dueDays}일이 지난 건수 (조회 시점 기준)`, s: 'note' }],
      [label('반려(건)'), intCell(cur.rejected), intCell(prev.rejected), diffNum(cur.rejected, prev.rejected), ''],
      [],
      [{ v: `※ 처리 기한은 민원별 기한 데이터가 없어 접수 후 ${overview.dueDays}일을 표준 기한으로 계산했습니다. '데이터 없음'은 계산에 필요한 데이터가 없다는 뜻이며 0과 다릅니다.`, s: 'note' }],
      [{ v: `※ 처리 완료로 표시됐지만 완료 처리 시각이 기록되지 않은 민원: ${overview.meta.completedWithoutTime}건 (평균 처리 기간·기한 준수율·기간별 처리 완료 건수에서 제외)`, s: 'note' }],
    ],
  };

  const trend = {
    name: '기간별 추이',
    widths: [16, 14, 14, 24],
    rows: [
      head('구간', '접수(건)', '처리 완료(건)', '평균 처리 기간(시간)'),
      ...overview.trend.map((b) => [{ v: b.label, s: 'text' }, intCell(b.received), intCell(b.completed), hours(b.avgDurationMs)]),
    ],
  };

  const categories = {
    name: '민원 유형별',
    widths: [22, 14, 14],
    rows: [
      head('민원 유형', '건수', '비율'),
      ...(overview.categories.length
        ? overview.categories.map((c) => [{ v: c.name, s: 'text' }, intCell(c.count), percentCell(c.pct)])
        : [[NO_DATA]]),
    ],
  };

  const officerSheet = {
    name: '담당자별 성과',
    widths: [16, 28, 12, 12, 12, 12, 10, 12, 22, 14, 12],
    rows: [
      head('담당자', '이메일', '전체 배정', '처리 완료', '처리 중', '처리 대기', '반려', '처리율', '평균 처리 기간(시간)', '기한 준수율', '기한 초과'),
      ...(overview.officers.length
        ? overview.officers.map((o) => [
          { v: o.username, s: 'text' }, { v: o.email, s: 'text' }, intCell(o.assigned), intCell(o.completed), intCell(o.processing), intCell(o.waiting), intCell(o.rejected),
          percentCell(o.completionRate), hours(o.avgDurationMs), percentCell(o.onTimeRate), intCell(o.overdue),
        ])
        : [[NO_DATA]]),
      [],
      [{ v: `미배정 민원(담당자 없음): ${overview.unassigned}건`, s: 'note' }],
    ],
  };

  const normalized = stats.normalizeRows(rows).filter((r) => r.createdMs >= Date.parse(`${overview.range.start}T00:00:00+09:00`) && r.createdMs <= Date.parse(`${overview.range.end}T23:59:59.999+09:00`));
  const nowMs = Date.now();
  const list = {
    name: '민원 목록',
    widths: [10, 40, 14, 12, 20, 20, 18, 16, 12],
    rows: [
      head('번호', '제목', '민원 유형', '상태', '접수 일시', '처리 완료 일시', '처리 소요(시간)', '담당자', '기한 초과'),
      ...(normalized.length
        ? normalized.sort((a, b) => b.createdMs - a.createdMs).map((r) => {
          const duration = stats.durationMs(r);
          const overdue = stats.OPEN_STATUSES.includes(r.status) && nowMs - r.createdMs > overview.dueDays * stats.DAY_MS;
          return [
            intCell(r.id), { v: r.title, s: 'text' }, { v: r.category, s: 'text' }, { v: STATUS_LABEL[r.status] || r.status, s: 'text' },
            { v: fmtKst(r.created_at), s: 'text' }, { v: r.completedMs !== null ? fmtKst(r.completedMs) : '', s: 'text' },
            r.status === 'COMPLETED' ? hours(duration) : '', { v: r.assignee_name || '미배정', s: 'text' }, { v: overdue ? '초과' : '', s: 'text' },
          ];
        })
        : [[NO_DATA]]),
    ],
  };
  return [summary, trend, categories, officerSheet, list];
};

// 선택한 기간의 통계를 Excel(.xlsx)로 내려준다
const exportDeptStats = async (req, res) => {
  try {
    const result = await computeOverview(req.user.id, req.query, res);
    if (!result) return;
    const buffer = buildXlsx(buildExportSheets(result));
    const { start, end } = result.overview.range;
    const safeDept = (result.dept.deptName || 'dept').replace(/[\\/:*?"<>|\s]+/g, '');
    const utf8Name = encodeURIComponent(`부서통계_${safeDept}_${start}_${end}.xlsx`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="dept-stats_${start}_${end}.xlsx"; filename*=UTF-8''${utf8Name}`);
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ message: 'Excel 파일 생성 실패', error: err.message });
  }
};

// AI 부서 통계 분석: 서버가 선택 기간의 통계를 직접 계산해서 보낸다 (클라이언트가 보낸 수치는 사용하지 않는다)
const analyzeDeptStats = async (req, res) => {
  try {
    if (!process.env.GEMINI_KEY) return res.status(500).json({ message: '서버에 Gemini API 키가 설정되어 있지 않습니다.', data: null });
    const last = lastAiCall.get(req.user.id) || 0;
    const wait = AI_COOLDOWN_MS - (Date.now() - last);
    if (wait > 0) return res.status(429).json({ message: `AI 분석은 ${Math.ceil(wait / 1000)}초 후에 다시 실행할 수 있습니다.`, data: null });

    const result = await computeOverview(req.user.id, req.body || {}, res);
    if (!result) return;
    if (result.overview.summary.current.total === 0) {
      return res.status(400).json({ message: '선택한 기간에 접수된 민원이 없어 AI 분석을 할 수 없습니다.', data: null });
    }
    lastAiCall.set(req.user.id, Date.now());
    try {
      const data = await ai.analyze(result.overview, result.dept.deptName);
      res.json({ message: 'AI 분석 완료', data });
    } catch (err) {
      lastAiCall.delete(req.user.id);
      console.error('AI 부서 통계 분석 실패:', err.message);
      res.status(502).json({ message: 'AI 분석에 실패했습니다. 잠시 후 다시 시도해 주세요.', data: null });
    }
  } catch (err) {
    res.status(500).json({ message: 'AI 분석 요청 처리 실패', error: err.message, data: null });
  }
};

module.exports = { getDeptOverview, getDeptOfficerDetail, exportDeptStats, analyzeDeptStats, buildExportSheets };
