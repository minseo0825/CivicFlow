// 부서 통계·분석 계산 모듈 (DB 접근과 계산을 분리해 검증하기 쉽게 만든다)
//
// 계산 기준
//  - 조회 기간: 한국 시간(UTC+9) 기준 시작일 00:00 ~ 종료일 23:59:59
//  - 대상 민원: 접수일(created_at)이 조회 기간 안에 있는 부서 민원
//  - 부서 민원 판정: 확정 부서(department_id) > 배정된 담당자의 부서 > AI 추천 부서명 순으로 우선한다
//  - 처리 완료 시각: process_history 에서 COMPLETED 로 전환된 최초 시각
//  - 상태 기준: 조회 시점의 현재 상태 (처리율, 미처리, 기한 초과)
//  - 처리 기한: 접수 후 DUE_DAYS 일 (DB 에 민원별 기한이 없어 표준 기한으로 계산)
//  - 계산할 수 있는 데이터가 없으면 0 이 아니라 null(= 데이터 없음)을 돌려준다

const DUE_DAYS = 7;
const DAY_MS = 86400000;
const KST_OFFSET_MS = 9 * 3600000;
const OPEN_STATUSES = ['SUBMITTED', 'ASSIGNED', 'PROCESSING'];
const WAITING_STATUSES = ['SUBMITTED', 'ASSIGNED'];
const MAX_DAILY_BUCKETS = 366;
const MAX_RANGE_DAYS = 800;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n) => String(n).padStart(2, '0');

// 'YYYY-MM-DD' 검증 (실제 존재하는 날짜만 허용)
const isValidDate = (value) => {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
};

// 한국 날짜(YYYY-MM-DD) 00:00 에 해당하는 UTC 시각(ms)
const kstDayStartMs = (dateStr) => Date.parse(`${dateStr}T00:00:00Z`) - KST_OFFSET_MS;

// UTC 시각(ms)을 한국 날짜 문자열로 변환
const toKstDate = (ms) => new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10);

const addDays = (dateStr, days) => toKstDate(kstDayStartMs(dateStr) + days * DAY_MS);

// 조회 기간 검증과 이전 동일 기간 계산
const buildRange = (start, end) => {
  if (!isValidDate(start) || !isValidDate(end)) return { error: '조회 기간 형식이 올바르지 않습니다. (YYYY-MM-DD)' };
  if (end < start) return { error: '종료일은 시작일 이후여야 합니다.' };
  const days = Math.round((kstDayStartMs(end) - kstDayStartMs(start)) / DAY_MS) + 1;
  if (days > MAX_RANGE_DAYS) return { error: `조회 기간은 최대 ${MAX_RANGE_DAYS}일까지 설정할 수 있습니다.` };
  const prevEnd = addDays(start, -1);
  const prevStart = addDays(start, -days);
  return {
    range: {
      start, end, days,
      startMs: kstDayStartMs(start),
      endMs: kstDayStartMs(end) + DAY_MS - 1,
    },
    prevRange: {
      start: prevStart, end: prevEnd, days,
      startMs: kstDayStartMs(prevStart),
      endMs: kstDayStartMs(prevEnd) + DAY_MS - 1,
    },
  };
};

// 조회 기간 길이에 맞는 기본 집계 단위
const defaultGranularity = (days) => (days <= 31 ? 'day' : days <= 120 ? 'week' : 'month');

// 집계 단위 검증 (일별은 366구간까지)
const resolveGranularity = (requested, days) => {
  const g = requested || defaultGranularity(days);
  if (!['day', 'week', 'month'].includes(g)) return { error: '집계 단위가 올바르지 않습니다.' };
  if (g === 'day' && days > MAX_DAILY_BUCKETS) return { error: `일별 집계는 최대 ${MAX_DAILY_BUCKETS}일까지 볼 수 있습니다. 주별 또는 월별을 선택해주세요.` };
  return { granularity: g };
};

const toMs = (value) => (value ? new Date(value).getTime() : null);
const isCompleted = (r) => r.status === 'COMPLETED';
const inRange = (ms, range) => ms !== null && ms >= range.startMs && ms <= range.endMs;
const average = (list) => (list.length ? list.reduce((s, v) => s + v, 0) / list.length : null);
const ratio = (num, den) => (den > 0 ? num / den : null);

// 민원 목록 -> 계산에 쓰는 정규화된 행 (밀리초 시각)
const normalizeRows = (rows) => rows.map((r) => ({
  ...r,
  createdMs: toMs(r.created_at),
  completedMs: isCompleted(r) ? toMs(r.completed_at) : null,
  category: r.ai_category || '미분류',
}));

// 처리 소요 시간(ms): 완료 시각이 있는 완료 민원만 계산, 음수는 데이터 오류로 제외
const durationMs = (r) => (r.completedMs !== null && r.createdMs !== null && r.completedMs >= r.createdMs ? r.completedMs - r.createdMs : null);

// 민원 묶음의 핵심 지표
const computeMetrics = (cohort, nowMs) => {
  const total = cohort.length;
  const completed = cohort.filter(isCompleted);
  const durations = completed.map(durationMs).filter((d) => d !== null);
  const onTime = durations.filter((d) => d <= DUE_DAYS * DAY_MS).length;
  const open = cohort.filter((r) => OPEN_STATUSES.includes(r.status));
  const overdue = open.filter((r) => r.createdMs !== null && nowMs - r.createdMs > DUE_DAYS * DAY_MS);
  return {
    total,
    completed: completed.length,
    completionRate: ratio(completed.length, total),
    avgDurationMs: average(durations),
    durationSamples: durations.length,
    onTimeRate: ratio(onTime, durations.length),
    onTimeCount: onTime,
    open: open.length,
    processing: cohort.filter((r) => r.status === 'PROCESSING').length,
    waiting: cohort.filter((r) => WAITING_STATUSES.includes(r.status)).length,
    rejected: cohort.filter((r) => r.status === 'REJECTED').length,
    overdue: overdue.length,
  };
};

// 집계 구간 만들기 (데이터가 없는 구간도 0건으로 채운다)
const buildBuckets = (range, granularity) => {
  const buckets = [];
  const startKst = new Date(kstDayStartMs(range.start) + KST_OFFSET_MS);
  const endKstMs = kstDayStartMs(range.end) + KST_OFFSET_MS;
  const push = (cursorUtc, nextUtc, label) => buckets.push({ key: toKstDate(cursorUtc - KST_OFFSET_MS), label, fromMs: cursorUtc - KST_OFFSET_MS, toMs: nextUtc - KST_OFFSET_MS - 1 });

  if (granularity === 'day') {
    for (let t = startKst.getTime(); t <= endKstMs; t += DAY_MS) {
      const d = new Date(t);
      push(t, t + DAY_MS, `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}`);
    }
  } else if (granularity === 'week') {
    // 월요일 시작 주 (조회 기간 안의 날짜만 구간에 포함되도록 기간 경계로 자른다)
    const day = startKst.getUTCDay();
    let t = startKst.getTime() - ((day + 6) % 7) * DAY_MS;
    for (; t <= endKstMs; t += 7 * DAY_MS) {
      const from = Math.max(t, startKst.getTime());
      const to = Math.min(t + 7 * DAY_MS, endKstMs + DAY_MS);
      const d = new Date(from);
      push(from, to, `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}~`);
    }
  } else {
    let y = startKst.getUTCFullYear();
    let m = startKst.getUTCMonth();
    for (;;) {
      const monthStart = Date.UTC(y, m, 1);
      if (monthStart > endKstMs) break;
      const from = Math.max(monthStart, startKst.getTime());
      const to = Math.min(Date.UTC(y, m + 1, 1), endKstMs + DAY_MS);
      push(from, to, `${y}.${pad(m + 1)}`);
      m += 1;
      if (m > 11) { m = 0; y += 1; }
    }
  }
  return buckets;
};

// 기간별 접수·처리 완료 건수와 평균 처리 기간
const computeTrend = (rows, range, granularity) => {
  const buckets = buildBuckets(range, granularity).map((b) => ({ ...b, received: 0, completed: 0, durations: [] }));
  const find = (ms) => buckets.find((b) => ms >= b.fromMs && ms <= b.toMs);
  rows.forEach((r) => {
    if (r.createdMs !== null) { const b = find(r.createdMs); if (b) b.received += 1; }
    if (isCompleted(r) && r.completedMs !== null) {
      const b = find(r.completedMs);
      if (b) { b.completed += 1; const d = durationMs(r); if (d !== null) b.durations.push(d); }
    }
  });
  return buckets.map((b) => ({
    key: b.key, label: b.label, received: b.received, completed: b.completed,
    avgDurationMs: average(b.durations), durationSamples: b.durations.length,
  }));
};

// 민원 유형별 건수·비율 (AI 분류값 기준, 없으면 '미분류')
const computeCategories = (cohort) => {
  const map = new Map();
  cohort.forEach((r) => map.set(r.category, (map.get(r.category) || 0) + 1));
  return [...map.entries()]
    .map(([name, count]) => ({ name, count, pct: cohort.length ? count / cohort.length : null }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
};

// 담당자별 성과
const computeOfficers = (cohort, officers, nowMs) => officers.map((o) => {
  const mine = cohort.filter((r) => r.assigned_to === o.id);
  const m = computeMetrics(mine, nowMs);
  return {
    id: o.id, username: o.username, email: o.email, profile_image_url: o.profile_image_url ?? null,
    assigned: m.total, completed: m.completed, processing: m.processing, waiting: m.waiting, rejected: m.rejected,
    completionRate: m.completionRate, avgDurationMs: m.avgDurationMs, onTimeRate: m.onTimeRate, overdue: m.overdue,
  };
});

// 전체 통계 묶음 (카드, 추이, 유형, 담당자, 이전 기간 비교)
const buildOverview = ({ rows, officers, range, prevRange, granularity, nowMs }) => {
  const all = normalizeRows(rows);
  const cohort = all.filter((r) => inRange(r.createdMs, range));
  const prevCohort = all.filter((r) => inRange(r.createdMs, prevRange));
  const completedWithoutTime = cohort.filter((r) => isCompleted(r) && durationMs(r) === null).length;
  return {
    range: { start: range.start, end: range.end, days: range.days },
    prevRange: { start: prevRange.start, end: prevRange.end, days: prevRange.days },
    granularity,
    dueDays: DUE_DAYS,
    summary: { current: computeMetrics(cohort, nowMs), previous: computeMetrics(prevCohort, nowMs) },
    trend: computeTrend(all, range, granularity),
    categories: computeCategories(cohort),
    officers: computeOfficers(cohort, officers, nowMs),
    unassigned: cohort.filter((r) => r.assigned_to === null || r.assigned_to === undefined).length,
    meta: { completedWithoutTime, asOf: new Date(nowMs).toISOString() },
  };
};

// 담당자 한 명의 상세: 유형별 처리 현황과 배정 민원 목록
const buildOfficerDetail = ({ rows, officer, range, nowMs }) => {
  const cohort = normalizeRows(rows).filter((r) => inRange(r.createdMs, range) && r.assigned_to === officer.id);
  const metrics = computeMetrics(cohort, nowMs);
  const byCategory = new Map();
  cohort.forEach((r) => {
    const c = byCategory.get(r.category) || { name: r.category, total: 0, completed: 0, processing: 0, waiting: 0 };
    c.total += 1;
    if (isCompleted(r)) c.completed += 1;
    else if (r.status === 'PROCESSING') c.processing += 1;
    else if (WAITING_STATUSES.includes(r.status)) c.waiting += 1;
    byCategory.set(r.category, c);
  });
  return {
    officer: { id: officer.id, username: officer.username, email: officer.email, profile_image_url: officer.profile_image_url ?? null },
    metrics,
    categories: [...byCategory.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'ko')),
    complaints: cohort
      .sort((a, b) => b.createdMs - a.createdMs)
      .map((r) => ({
        id: r.id, title: r.title, category: r.category, status: r.status,
        created_at: r.created_at, completed_at: r.completedMs !== null ? new Date(r.completedMs).toISOString() : null,
        durationMs: durationMs(r),
        overdue: OPEN_STATUSES.includes(r.status) && r.createdMs !== null && nowMs - r.createdMs > DUE_DAYS * DAY_MS,
      })),
  };
};

module.exports = {
  DUE_DAYS, DAY_MS, OPEN_STATUSES, WAITING_STATUSES,
  isValidDate, buildRange, defaultGranularity, resolveGranularity,
  normalizeRows, computeMetrics, computeTrend, computeCategories, computeOfficers,
  buildOverview, buildOfficerDetail, durationMs,
};
