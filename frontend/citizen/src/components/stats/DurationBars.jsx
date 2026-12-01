import { useState } from 'react';
import { durationUnit, niceTicks, fmtDuration, fmtNum, NO_DATA } from './statsFormat';

const W = 420;
const H = 230;
const PAD = { l: 40, r: 8, t: 12, b: 28 };

// 기간별 평균 처리 기간 세로 막대그래프 (완료 민원이 없는 구간은 '데이터 없음')
export default function DurationBars({ points, periodAvgMs }) {
  const [hover, setHover] = useState(null);
  const withData = points.filter((p) => p.avgDurationMs !== null);
  if (!withData.length) {
    return <div className="ds-empty">처리 완료된 민원이 없어 평균 처리 기간을 계산할 수 없습니다 ({NO_DATA})</div>;
  }
  const maxMs = Math.max(...withData.map((p) => p.avgDurationMs), periodAvgMs || 0);
  const unit = durationUnit(maxMs);
  const { max, ticks } = niceTicks(maxMs / unit.div, 4);
  const n = points.length;
  const innerW = W - PAD.l - PAD.r;
  const innerH = H - PAD.t - PAD.b;
  const slot = innerW / n;
  const bw = Math.max(2, Math.min(28, slot * 0.62));
  const yv = (v) => PAD.t + innerH - (v / max) * innerH;
  const labelStep = Math.max(1, Math.ceil(n / 7));

  // 추세: 데이터가 있는 마지막 두 구간 비교
  let trend = null;
  if (withData.length >= 2) {
    const a = withData[withData.length - 2].avgDurationMs;
    const b = withData[withData.length - 1].avgDurationMs;
    const rel = a ? Math.round(((b - a) / a) * 1000) / 10 : null;
    trend = rel === null ? null : rel === 0 ? '직전 구간과 동일' : `직전 구간 대비 ${Math.abs(rel)}% ${rel < 0 ? '단축' : '증가'}`;
  }
  const hp = hover !== null ? points[hover] : null;

  return (
    <div className="ds-bars">
      <div className="ds-bars-note">
        {periodAvgMs !== null && periodAvgMs !== undefined && <span>기간 평균 <strong>{fmtDuration(periodAvgMs)}</strong></span>}
        {trend && <span className={trend.includes('단축') ? 'good' : trend.includes('증가') ? 'bad' : ''}>{trend}</span>}
      </div>
      <div className="ds-chart-wrap" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="ds-svg" role="img" aria-label="기간별 평균 처리 기간">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={W - PAD.r} y1={yv(t)} y2={yv(t)} stroke={t === 0 ? '#cfd6df' : '#eef0f3'} />
              <text x={PAD.l - 6} y={yv(t) + 4} textAnchor="end" fontSize="10" fill="#8a94a3">{fmtNum(t)}{t === ticks[ticks.length - 1] ? unit.name : ''}</text>
            </g>
          ))}
          {periodAvgMs !== null && periodAvgMs !== undefined && (
            <line x1={PAD.l} x2={W - PAD.r} y1={yv(periodAvgMs / unit.div)} y2={yv(periodAvgMs / unit.div)} stroke="#f59e0b" strokeDasharray="5 3" strokeWidth="1.5" />
          )}
          {points.map((p, i) => {
            const cx = PAD.l + slot * i + slot / 2;
            const has = p.avgDurationMs !== null;
            const h = has ? Math.max(2, innerH - (yv(p.avgDurationMs / unit.div) - PAD.t)) : 0;
            return (
              <g key={p.key} onMouseEnter={() => setHover(i)}>
                <rect x={PAD.l + slot * i} y={PAD.t} width={slot} height={innerH} fill="transparent" />
                {has
                  ? <rect x={cx - bw / 2} y={PAD.t + innerH - h} width={bw} height={h} rx="2" fill={hover === i ? '#0d3a7a' : '#1555a4'} />
                  : <line x1={cx - bw / 3} x2={cx + bw / 3} y1={PAD.t + innerH - 2} y2={PAD.t + innerH - 2} stroke="#d1d5db" strokeWidth="2" />}
                {(i % labelStep === 0 || i === n - 1) && <text x={cx} y={H - 9} textAnchor="middle" fontSize="10" fill="#8a94a3">{p.label}</text>}
              </g>
            );
          })}
        </svg>
        {hp && (
          <div className="ds-tip" style={{ left: `${((PAD.l + slot * hover + slot / 2) / W) * 100}%`, transform: `translateX(${hover > n * 0.6 ? '-105%' : '10px'})` }}>
            <div className="ds-tip-title">{hp.label}</div>
            <div className="ds-tip-row">평균 처리 기간 <strong>{hp.avgDurationMs === null ? NO_DATA : fmtDuration(hp.avgDurationMs)}</strong></div>
            <div className="ds-tip-row">처리 완료 <strong>{fmtNum(hp.completed)}건</strong></div>
          </div>
        )}
      </div>
    </div>
  );
}
