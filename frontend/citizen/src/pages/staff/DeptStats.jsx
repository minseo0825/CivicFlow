import { useState, useEffect, useRef, useCallback } from 'react';
import { API_BASE_URL } from '../../config/api';
import { apiFetch, describeError } from '../../utils/staffApi';
import StatIcon from '../../components/stats/StatIcons';
import TrendChart from '../../components/stats/TrendChart';
import CategoryDonut from '../../components/stats/CategoryDonut';
import DurationBars from '../../components/stats/DurationBars';
import OfficerBars from '../../components/stats/OfficerBars';
import OfficerPerformance from '../../components/stats/OfficerPerformance';
import OfficerDetailModal from '../../components/stats/OfficerDetailModal';
import AiAnalysisCard from '../../components/stats/AiAnalysisCard';
import { fmtNum, fmtPct, fmtDuration, deltaInfo, GRAN_LABEL, dotDate, NO_DATA } from '../../components/stats/statsFormat';
import '../../styles/deptStats.css';

const pad = (n) => String(n).padStart(2, '0');
const KST_MS = 9 * 3600000;

// 한국 시간 기준 오늘 날짜 (YYYY-MM-DD)
const todayKst = () => new Date(Date.now() + KST_MS).toISOString().slice(0, 10);
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const shiftDays = (dateStr, days) => new Date(Date.parse(`${dateStr}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

// 빠른 선택 기간 계산 (이번 달·올해는 오늘까지)
const presetRange = (key) => {
  const today = todayKst();
  const [y, m] = today.split('-').map(Number);
  if (key === 'thisMonth') return { start: ymd(y, m, 1), end: today };
  if (key === 'lastMonth') {
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    return { start: ymd(py, pm, 1), end: ymd(py, pm, new Date(Date.UTC(py, pm, 0)).getUTCDate()) };
  }
  if (key === 'last3') {
    const sm = m - 2 <= 0 ? m + 10 : m - 2;
    const sy = m - 2 <= 0 ? y - 1 : y;
    return { start: ymd(sy, sm, 1), end: today };
  }
  return { start: ymd(y, 1, 1), end: today };
};

const PRESETS = [
  { key: 'thisMonth', label: '이번 달' },
  { key: 'lastMonth', label: '지난달' },
  { key: 'last3', label: '최근 3개월' },
  { key: 'thisYear', label: '올해' },
  { key: 'custom', label: '직접 설정' },
];

// 부서 관리자 전용 부서 통계·분석 페이지
export default function DeptStats() {
  const [preset, setPreset] = useState('thisMonth');
  const [range, setRange] = useState(() => presetRange('thisMonth'));
  const [granularity, setGranularity] = useState('auto');
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [selected, setSelected] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const reqId = useRef(0);

  const rangeValid = range.start && range.end && range.start <= range.end;
  const days = rangeValid ? Math.round((Date.parse(`${range.end}T00:00:00Z`) - Date.parse(`${range.start}T00:00:00Z`)) / 86400000) + 1 : 0;
  const dayDisabled = days > 366;
  const effectiveGran = granularity === 'day' && dayDisabled ? 'auto' : granularity;

  const queryString = useCallback(() => {
    const q = new URLSearchParams({ start: range.start, end: range.end });
    if (effectiveGran !== 'auto') q.set('granularity', effectiveGran);
    return q.toString();
  }, [range.start, range.end, effectiveGran]);

  // 기간·집계 단위가 바뀌면 자동으로 다시 조회 (늦게 도착한 이전 응답은 무시)
  useEffect(() => {
    if (!rangeValid) return undefined;
    const id = ++reqId.current;
    setState((s) => ({ ...s, loading: true, error: '' }));
    apiFetch(`/stats/dept/overview?${queryString()}`)
      .then((data) => { if (id === reqId.current) setState({ loading: false, error: '', data }); })
      .catch((e) => { if (id === reqId.current) setState((s) => ({ ...s, loading: false, error: describeError(e) })); });
    return undefined;
  }, [rangeValid, queryString, attempt]);

  const choosePreset = (key) => {
    setPreset(key);
    if (key !== 'custom') setRange(presetRange(key));
  };

  const changeDate = (field, value) => {
    setPreset('custom');
    setRange((r) => ({ ...r, [field]: value }));
  };

  // 선택한 기간의 통계를 Excel 파일로 내려받는다
  const download = async () => {
    setExporting(true);
    setExportError('');
    try {
      const res = await fetch(`${API_BASE_URL}/stats/dept/export?${queryString()}`, {
        headers: { Authorization: `Bearer ${sessionStorage.getItem('civicflow_token')}` },
      });
      if (!res.ok) {
        let msg = `다운로드 실패 (${res.status})`;
        try { msg = (await res.json()).message || msg; } catch (e) { /* 본문 없음 */ }
        throw new Error(msg);
      }
      const blob = await res.blob();
      const cd = res.headers.get('Content-Disposition') || '';
      const m = cd.match(/filename\*=UTF-8''([^;]+)/i);
      const name = m ? decodeURIComponent(m[1]) : `dept-stats_${range.start}_${range.end}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setExportError(e instanceof TypeError ? '서버에 연결할 수 없습니다.' : e.message);
    } finally {
      setExporting(false);
    }
  };

  const d = state.data;
  const cur = d?.summary.current;
  const prev = d?.summary.previous;
  const shownGran = d?.granularity;

  const kpis = cur ? [
    { key: 'total', label: '총 접수 민원', icon: 'inbox', tone: '', value: `${fmtNum(cur.total)}`, unit: '건', desc: '조회 기간 접수', delta: deltaInfo({ kind: 'count', cur: cur.total, prev: prev.total, good: null }) },
    { key: 'rate', label: '민원 처리율', icon: 'check', tone: 'green', value: cur.completionRate === null ? null : fmtPct(cur.completionRate, 1), desc: `처리 완료 ${fmtNum(cur.completed)}건 / 접수 ${fmtNum(cur.total)}건`, delta: deltaInfo({ kind: 'rate', cur: cur.completionRate, prev: prev.completionRate, good: 'up' }) },
    { key: 'avg', label: '평균 처리 기간', icon: 'clock', tone: 'slate', value: cur.avgDurationMs === null ? null : fmtDuration(cur.avgDurationMs), desc: cur.avgDurationMs === null ? '완료된 민원 없음' : `완료 ${fmtNum(cur.durationSamples)}건 기준`, delta: deltaInfo({ kind: 'duration', cur: cur.avgDurationMs, prev: prev.avgDurationMs, good: 'down' }) },
    { key: 'ontime', label: '기한 준수율', icon: 'shield', tone: 'green', value: cur.onTimeRate === null ? null : fmtPct(cur.onTimeRate, 1), desc: `접수 후 ${d.dueDays}일 이내 처리`, delta: deltaInfo({ kind: 'rate', cur: cur.onTimeRate, prev: prev.onTimeRate, good: 'up' }) },
    { key: 'open', label: '미처리 민원', icon: 'hourglass', tone: 'amber', value: `${fmtNum(cur.open)}`, unit: '건', desc: `처리 중 ${fmtNum(cur.processing)} · 대기 ${fmtNum(cur.waiting)}`, delta: deltaInfo({ kind: 'count', cur: cur.open, prev: prev.open, good: 'down' }) },
    { key: 'overdue', label: '기한 초과 민원', icon: 'alert', tone: 'red', value: `${fmtNum(cur.overdue)}`, unit: '건', desc: `미처리 중 ${d.dueDays}일 초과`, delta: deltaInfo({ kind: 'count', cur: cur.overdue, prev: prev.overdue, good: 'down' }) },
  ] : [];

  return (
    <div className="s-page active ds-page">
      <div className="ds-head">
        <div>
          <h1 className="ds-title">부서 통계·분석</h1>
          <div className="ds-sub">{d?.department?.name ? `${d.department.name} · ` : ''}부서 전체 민원 처리 현황과 담당자별 실적을 확인할 수 있습니다.</div>
        </div>
        <div className="ds-controls">
          <div className="ds-presets" role="group" aria-label="조회 기간">
            {PRESETS.map((p) => (
              <button key={p.key} type="button" className={preset === p.key ? 'on' : ''} onClick={() => choosePreset(p.key)}>{p.label}</button>
            ))}
          </div>
          <div className="ds-dates">
            <input type="date" value={range.start} max={range.end || undefined} onChange={(e) => changeDate('start', e.target.value)} aria-label="시작일" />
            <span>~</span>
            <input type="date" value={range.end} min={range.start || undefined} onChange={(e) => changeDate('end', e.target.value)} aria-label="종료일" />
          </div>
          <button type="button" className="ds-btn" onClick={download} disabled={exporting || !rangeValid}>{exporting ? '생성 중...' : 'Excel 다운로드'}</button>
        </div>
      </div>

      <div className="ds-rangebar">
        <span>
          {rangeValid ? `조회 기간 ${dotDate(range.start)} ~ ${dotDate(range.end)} (${fmtNum(days)}일)` : '시작일과 종료일을 올바르게 선택해주세요 (종료일은 시작일 이후)'}
          {d && ` · 비교 기간 ${dotDate(d.prevRange.start)} ~ ${dotDate(d.prevRange.end)}`}
        </span>
        <span>{state.loading && d ? '불러오는 중...' : ''}</span>
      </div>

      {exportError && <div className="ds-banner error" role="alert">Excel 다운로드에 실패했습니다. {exportError}</div>}
      {state.error && (
        <div className="ds-banner error" role="alert">
          통계를 불러오지 못했습니다. {state.error}
          <button type="button" className="ds-link" onClick={() => setAttempt((a) => a + 1)}>다시 시도</button>
        </div>
      )}

      {!d && state.loading && <div className="s-card ds-card"><div className="ds-empty">통계를 불러오는 중입니다...</div></div>}

      {d && (
        <div className={`ds-page${state.loading ? ' ds-loading-dim' : ''}`} style={{ gap: 16 }}>
          {d.meta.completedWithoutTime > 0 && (
            <div className="ds-banner warn">처리 완료로 표시되었지만 완료 시각 기록이 없는 민원 {fmtNum(d.meta.completedWithoutTime)}건은 평균 처리 기간·기한 준수율·추이 그래프의 처리 완료 집계에서 제외되었습니다.</div>
          )}

          <div className="ds-kpis">
            {kpis.map((k) => (
              <div key={k.key} className="s-card ds-kpi">
                <div className="ds-kpi-top">
                  <span className="ds-kpi-label">{k.label}</span>
                  <span className={`ds-kpi-icon ${k.tone}`}><StatIcon name={k.icon} /></span>
                </div>
                {k.value === null
                  ? <div className="ds-kpi-value nodata">{NO_DATA}</div>
                  : <div className="ds-kpi-value">{k.value}{k.unit && <small>{k.unit}</small>}</div>}
                <div className="ds-kpi-desc">{k.desc}</div>
                <div className={`ds-delta ${k.delta.tone}`}>{k.delta.arrow} {k.delta.text}<span>{k.delta.tone === 'none' ? '' : '이전 기간 대비'}</span></div>
              </div>
            ))}
          </div>

          <div className="s-card ds-card">
            <div className="ds-card-head">
              <div>
                <div className="ds-card-title">민원 접수 vs 처리 완료 추이</div>
                <div className="ds-card-sub">{GRAN_LABEL[shownGran]} 집계 · 접수는 접수일, 처리 완료는 완료 처리일 기준 · 민원이 없는 기간은 0건으로 표시</div>
              </div>
              <div className="ds-seg" role="group" aria-label="집계 단위">
                {[['auto', '자동'], ['day', '일별'], ['week', '주별'], ['month', '월별']].map(([k, label]) => (
                  <button key={k} type="button" className={granularity === k ? 'on' : ''} disabled={k === 'day' && dayDisabled} title={k === 'day' && dayDisabled ? '일별 집계는 366일까지 볼 수 있습니다' : undefined} onClick={() => setGranularity(k)}>{label}</button>
                ))}
              </div>
            </div>
            <div className="ds-key"><span><i style={{ background: '#1555a4' }} />접수</span><span><i style={{ background: '#22c55e' }} />처리 완료</span></div>
            <TrendChart points={d.trend} />
          </div>

          <div className="ds-trio">
            <div className="s-card ds-card">
              <div className="ds-card-head"><div><div className="ds-card-title">민원 유형별 분포</div><div className="ds-card-sub">AI 분류 기준 · 조회 기간 접수 민원</div></div></div>
              <div className="ds-card-body"><CategoryDonut categories={d.categories} total={cur.total} /></div>
            </div>
            <div className="s-card ds-card">
              <div className="ds-card-head"><div><div className="ds-card-title">기간별 평균 처리 시간</div><div className="ds-card-sub">{GRAN_LABEL[shownGran]} · 완료 처리일 기준 접수→완료 소요</div></div></div>
              <div className="ds-card-body"><DurationBars points={d.trend} periodAvgMs={cur.avgDurationMs} /></div>
            </div>
            <div className="s-card ds-card">
              <div className="ds-card-head"><div><div className="ds-card-title">담당자별 업무량</div><div className="ds-card-sub">배정 건수 vs 처리 완료 건수</div></div></div>
              <div className="ds-card-body"><OfficerBars officers={d.officers} unassigned={d.unassigned} /></div>
            </div>
          </div>

          <div className="s-card ds-card">
            <div className="ds-card-head"><div><div className="ds-card-title">담당자별 상세 성과</div><div className="ds-card-sub">행을 클릭하면 유형별 처리 현황과 배정된 민원 목록을 볼 수 있습니다.</div></div></div>
            <OfficerPerformance officers={d.officers} unassigned={d.unassigned} onSelect={setSelected} />
          </div>

          <AiAnalysisCard range={{ start: d.range.start, end: d.range.end }} />

          <div className="ds-footnote">
            <strong>산출 기준</strong> · 조회 기간에 접수된 민원을 기준으로 집계하며, 처리 상태는 현재 시점 기준입니다. 비교 기간은 조회 기간 바로 직전의 같은 길이 기간입니다.
            처리율 = 처리 완료 ÷ 접수, 평균 처리 기간 = 완료 민원의 (완료 시각 − 접수 시각) 평균, 기한 준수율 = {d.dueDays}일 이내 완료 ÷ 완료 시각이 있는 완료 민원,
            기한 초과 = 미처리 상태로 접수 후 {d.dueDays}일이 지난 민원 (민원별 처리 기한 데이터가 없어 {d.dueDays}일을 기본 기한으로 적용). 계산할 데이터가 없는 항목은 0이 아니라 &quot;{NO_DATA}&quot;로 표시됩니다.
          </div>
        </div>
      )}

      {selected && <OfficerDetailModal officer={selected} range={{ start: d.range.start, end: d.range.end }} onClose={() => setSelected(null)} />}
    </div>
  );
}
