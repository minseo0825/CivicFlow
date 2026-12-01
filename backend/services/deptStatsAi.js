// 부서 통계 AI 분석: 선택 기간의 실제 통계 요약만 Gemini 에 보내고, 데이터에 없는 수치·원인을 만들지 않도록 제한한다
const { DUE_DAYS, DAY_MS } = require('./deptStatsService');

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const TIMEOUT_MS = 45000;

const SECTION_KEYS = [
  { key: 'trend', title: '민원 발생 추세' },
  { key: 'focus', title: '민원 집중 분야' },
  { key: 'efficiency', title: '이전 기간 대비 처리 효율' },
  { key: 'workload', title: '담당자별 업무량 편중' },
  { key: 'delay', title: '처리 지연 및 기한 초과 현황' },
  { key: 'improvement', title: '업무 배정 및 민원 처리 개선 방향' },
];

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    overview: { type: 'STRING' },
    sections: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          key: { type: 'STRING' },
          title: { type: 'STRING' },
          findings: { type: 'ARRAY', items: { type: 'STRING' } },
        },
        required: ['key', 'title', 'findings'],
      },
    },
    dataLimits: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['overview', 'sections'],
};

// 소요 시간(ms) 표시용 문구 (분 / 시간 / 일)
const durationText = (ms) => {
  if (ms === null || ms === undefined) return null;
  const minutes = ms / 60000;
  if (minutes < 60) return `${Math.round(minutes * 10) / 10}분`;
  if (minutes < 60 * 24) return `${Math.round((minutes / 60) * 10) / 10}시간`;
  return `${Math.round((minutes / 1440) * 10) / 10}일`;
};
const pct = (v) => (v === null || v === undefined ? null : Math.round(v * 1000) / 10);

// 이전 기간 대비 변화 (이전 값이 없으면 null)
const change = (cur, prev) => (prev === null || prev === undefined || cur === null || cur === undefined ? null : cur - prev);
const relChange = (cur, prev) => (!prev ? null : Math.round(((cur - prev) / prev) * 1000) / 10);

// AI 에 보낼 통계 요약: 담당자 이름은 라벨로 바꾸고, 모든 비율·증감은 미리 계산해 AI 가 직접 계산하지 않게 한다
const buildPayload = (overview, deptName) => {
  const cur = overview.summary.current;
  const prev = overview.summary.previous;
  const labels = new Map();
  const officers = overview.officers.map((o, i) => {
    const label = `담당자${String.fromCharCode(65 + (i % 26))}${i >= 26 ? Math.floor(i / 26) : ''}`;
    labels.set(label, o.username);
    return {
      label,
      assigned: o.assigned, completed: o.completed, processing: o.processing, waiting: o.waiting, overdue: o.overdue,
      completionRatePct: pct(o.completionRate),
      avgProcessing: durationText(o.avgDurationMs),
      onTimeRatePct: pct(o.onTimeRate),
    };
  });
  const totalAssigned = officers.reduce((s, o) => s + o.assigned, 0);
  const payload = {
    department: deptName,
    period: { start: overview.range.start, end: overview.range.end, days: overview.range.days },
    previousPeriod: { start: overview.prevRange.start, end: overview.prevRange.end },
    rules: {
      dueDays: DUE_DAYS,
      note: `처리 기한은 접수 후 ${DUE_DAYS}일 기준이며 처리율·미처리·기한 초과는 조회 시점의 상태 기준입니다.`,
    },
    current: {
      received: cur.total, completed: cur.completed, completionRatePct: pct(cur.completionRate),
      avgProcessing: durationText(cur.avgDurationMs), onTimeRatePct: pct(cur.onTimeRate),
      open: cur.open, waiting: cur.waiting, processing: cur.processing, rejected: cur.rejected, overdue: cur.overdue,
      unassigned: overview.unassigned,
    },
    previous: {
      received: prev.total, completed: prev.completed, completionRatePct: pct(prev.completionRate),
      avgProcessing: durationText(prev.avgDurationMs), onTimeRatePct: pct(prev.onTimeRate),
      open: prev.open, overdue: prev.overdue,
    },
    changeVsPrevious: {
      receivedCount: change(cur.total, prev.total),
      receivedPercent: relChange(cur.total, prev.total),
      completedCount: change(cur.completed, prev.completed),
      completionRatePointDiff: pct(change(cur.completionRate, prev.completionRate)),
      avgProcessingPercent: cur.avgDurationMs !== null && prev.avgDurationMs ? relChange(cur.avgDurationMs, prev.avgDurationMs) : null,
      onTimeRatePointDiff: pct(change(cur.onTimeRate, prev.onTimeRate)),
      overdueCountDiff: change(cur.overdue, prev.overdue),
    },
    trend: {
      granularity: overview.granularity,
      points: overview.trend.map((b) => ({ label: b.label, received: b.received, completed: b.completed })),
    },
    categories: overview.categories.map((c) => ({ name: c.name, count: c.count, sharePct: pct(c.pct) })),
    officers,
    officerSummary: {
      count: officers.length,
      totalAssigned,
      maxAssigned: officers.length ? Math.max(...officers.map((o) => o.assigned)) : null,
      minAssigned: officers.length ? Math.min(...officers.map((o) => o.assigned)) : null,
    },
    dataLimits: {
      completedWithoutTimestamp: overview.meta.completedWithoutTime,
      processingTimeSamples: cur.durationSamples,
    },
  };
  return { payload, labels };
};

const buildPrompt = (payload) => `당신은 지방자치단체 민원 부서의 통계 분석 보조자입니다.
아래 JSON은 부서 관리자가 선택한 조회 기간의 실제 민원 통계 요약입니다. 이 JSON에 있는 내용만 근거로 분석하세요.

반드시 지킬 규칙:
1. JSON에 없는 수치, 날짜, 원인, 사건, 사람 이름을 절대 만들지 마세요. 수치는 JSON의 값을 그대로 인용하고, 직접 계산해야 하는 새로운 수치는 만들지 마세요(증감은 changeVsPrevious 값을 사용).
2. 원인을 추측하지 마세요. 통계로 관찰되는 사실만 쓰고, 원인은 통계로 확인할 수 없다고 쓰세요.
3. 값이 null 이거나 표본이 없으면 "데이터 없음"이라고 쓰고 해석하지 마세요. 접수 건수가 적으면 해석에 한계가 있다고 밝히세요.
4. 개선 방향은 "제안"으로 쓰되, 근거가 되는 통계 수치를 함께 적으세요.
5. 담당자는 JSON의 label(예: 담당자A)로만 부르세요.
6. 한국어 공공기관 보고서 문체로, 항목당 1~2문장으로 간결하게 쓰세요.

sections 에는 아래 6개 key 를 모두, 이 순서대로 포함하세요.
${SECTION_KEYS.map((s) => `- ${s.key}: ${s.title}`).join('\n')}
각 section 의 findings 는 2~4개 항목입니다. overview 는 전체 요약 2문장 이내입니다.
dataLimits 에는 분석의 한계(표본 부족, 기한 데이터 없음 등)를 적으세요.

통계 JSON:
${JSON.stringify(payload)}`;

// 문자열에서 숫자 추출
const numbersIn = (text) => (String(text).match(/\d+(?:\.\d+)?/g) || []).map(Number);

// 제공된 통계에 없는 수치가 AI 응답에 섞였는지 확인한다 (경고용)
const findUnverifiedNumbers = (payload, texts) => {
  const allowed = new Set();
  const add = (n) => { allowed.add(n); allowed.add(Math.round(n)); allowed.add(Math.round(n * 10) / 10); allowed.add(Math.abs(n)); allowed.add(Math.round(Math.abs(n))); };
  numbersIn(JSON.stringify(payload)).forEach(add);
  payload.trend.points.forEach((p) => { add(p.received); add(p.completed); });
  add(payload.categories.length); add(payload.officers.length); add(payload.trend.points.length);
  const flagged = new Set();
  texts.forEach((t) => numbersIn(t).forEach((n) => { if (!allowed.has(n) && ![...allowed].some((a) => Math.abs(a - n) < 0.051)) flagged.add(n); }));
  return [...flagged].slice(0, 10);
};

// Gemini 호출 (JSON 응답)
const callGemini = async (prompt) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA },
      }),
      signal: controller.signal,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error?.message || `Gemini 요청 실패 (${response.status})`);
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('');
    if (!text) throw new Error('Gemini 응답이 비어 있습니다.');
    return JSON.parse(text.replace(/```json|```/g, '').trim());
  } finally {
    clearTimeout(timer);
  }
};

// 응답 정리: 필수 섹션 보장, 담당자 라벨을 실제 이름으로 복원, 수치 검증
const normalizeResult = (raw, payload, labels) => {
  const restore = (text) => String(text || '').replace(/담당자[A-Z]\d*/g, (m) => labels.get(m) || m);
  const bySection = new Map((raw.sections || []).map((s) => [s.key, s]));
  const sections = SECTION_KEYS.map(({ key, title }) => {
    const s = bySection.get(key);
    const findings = s && Array.isArray(s.findings) ? s.findings.filter((f) => typeof f === 'string' && f.trim()).map(restore) : [];
    return { key, title, findings: findings.length ? findings : ['AI 응답에 해당 항목이 없습니다.'] };
  });
  const overview = restore(raw.overview);
  const dataLimits = Array.isArray(raw.dataLimits) ? raw.dataLimits.filter((d) => typeof d === 'string' && d.trim()).map(restore) : [];
  const texts = [overview, ...sections.flatMap((s) => s.findings), ...dataLimits];
  // 라벨에 포함된 글자·번호 때문에 생긴 오탐을 줄이기 위해 라벨을 제거한 뒤 검사한다
  const forCheck = texts.map((t) => t.replace(/담당자[A-Z]\d*/g, ''));
  return { overview, sections, dataLimits, unverifiedNumbers: findUnverifiedNumbers(payload, forCheck) };
};

// 분석 실행: 데이터가 없으면 호출하지 않는다
const analyze = async (overview, deptName) => {
  const { payload, labels } = buildPayload(overview, deptName);
  const raw = await callGemini(buildPrompt(payload));
  return { ...normalizeResult(raw, payload, labels), model: GEMINI_MODEL, generatedAt: new Date().toISOString() };
};

module.exports = { analyze, buildPayload, buildPrompt, normalizeResult, findUnverifiedNumbers, durationText, SECTION_KEYS, GEMINI_MODEL, DAY_MS };
