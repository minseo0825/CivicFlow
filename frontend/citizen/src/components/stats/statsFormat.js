// 부서 통계 화면 표시 형식 도우미 (데이터가 없으면 0 이 아니라 '데이터 없음'으로 표시)
export const NO_DATA = '데이터 없음';

export const fmtNum = (n) => Number(n).toLocaleString('ko-KR');
export const fmtCount = (n) => `${fmtNum(n)}건`;

// 0~1 비율 -> '50.0%'
export const fmtPct = (v, digits = 1) => (v === null || v === undefined ? NO_DATA : `${(v * 100).toFixed(digits)}%`);

// 소요 시간(ms) -> '5분' / '3.2시간' / '2.5일'
export const fmtDuration = (ms) => {
  if (ms === null || ms === undefined) return NO_DATA;
  const minutes = ms / 60000;
  if (minutes < 1) return '1분 미만';
  if (minutes < 60) return `${Math.round(minutes * 10) / 10}분`;
  if (minutes < 1440) return `${Math.round((minutes / 60) * 10) / 10}시간`;
  return `${Math.round((minutes / 1440) * 10) / 10}일`;
};

// 막대그래프 축에 쓸 시간 단위 (가장 긴 값 기준)
export const durationUnit = (maxMs) => {
  if (!maxMs || maxMs < 3600000) return { name: '분', div: 60000 };
  if (maxMs < 86400000) return { name: '시간', div: 3600000 };
  return { name: '일', div: 86400000 };
};

// 보기 좋은 축 눈금 (0 ~ max)
export const niceTicks = (max, count = 4) => {
  if (!max || max <= 0) return { max: 1, ticks: [0, 1] };
  const rough = max / count;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough) || pow * 10;
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return { max: top, ticks };
};

// 이전 기간 대비 증감 문구와 색 (good: 좋아지는 방향 up | down | null)
export const deltaInfo = ({ kind, cur, prev, good }) => {
  const tone = (diff) => (good === null || diff === 0 ? 'neutral' : (diff > 0) === (good === 'up') ? 'good' : 'bad');
  if (cur === null || cur === undefined || prev === null || prev === undefined) {
    return { text: '이전 기간 데이터 없음', tone: 'none', arrow: '' };
  }
  if (kind === 'count') {
    const diff = cur - prev;
    if (diff === 0) return { text: `이전 기간과 동일 (${fmtCount(prev)})`, tone: 'neutral', arrow: '' };
    if (prev === 0) return { text: `이전 기간 0건 → ${diff > 0 ? '+' : ''}${fmtCount(diff)}`, tone: tone(diff), arrow: diff > 0 ? '▲' : '▼' };
    const rel = Math.round((diff / prev) * 1000) / 10;
    return { text: `${diff > 0 ? '+' : ''}${fmtNum(diff)}건 (${rel > 0 ? '+' : ''}${rel}%)`, tone: tone(diff), arrow: diff > 0 ? '▲' : '▼' };
  }
  if (kind === 'rate') {
    const diff = Math.round((cur - prev) * 1000) / 10;
    if (diff === 0) return { text: '이전 기간과 동일', tone: 'neutral', arrow: '' };
    return { text: `${diff > 0 ? '+' : ''}${diff}%p`, tone: tone(diff), arrow: diff > 0 ? '▲' : '▼' };
  }
  // 소요 시간: 상대 변화율
  if (!prev) return { text: '이전 기간 데이터 없음', tone: 'none', arrow: '' };
  const rel = Math.round(((cur - prev) / prev) * 1000) / 10;
  if (rel === 0) return { text: '이전 기간과 동일', tone: 'neutral', arrow: '' };
  return { text: `${rel > 0 ? '+' : ''}${rel}%`, tone: tone(rel), arrow: rel > 0 ? '▲' : '▼' };
};

export const STATUS_LABEL = { SUBMITTED: '접수', ASSIGNED: '배정완료', PROCESSING: '처리 중', COMPLETED: '처리 완료', REJECTED: '반려' };
export const GRAN_LABEL = { day: '일별', week: '주별', month: '월별' };

// 기간 표시용 'YYYY.MM.DD'
export const dotDate = (s) => (s || '').replace(/-/g, '.');
