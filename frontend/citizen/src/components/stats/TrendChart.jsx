import { useState, useRef } from 'react';
import { niceTicks, fmtNum } from './statsFormat';

const W = 1000;
const H = 270;
const PAD = { l: 44, r: 20, t: 16, b: 34 };

// 기간별 민원 접수·처리 완료 추이 꺾은선 그래프 (마우스를 올리면 날짜와 정확한 건수 표시)
export default function TrendChart({ points }) {
  const [hover, setHover] = useState(null);
  const wrapRef = useRef(null);
  const n = points.length;
  const maxVal = Math.max(4, ...points.map((p) => Math.max(p.received, p.completed)));
  const { max, ticks } = niceTicks(maxVal, 4);
  const innerW = W - PAD.l - PAD.r;
  const innerH = H - PAD.t - PAD.b;
  const x = (i) => PAD.l + (n === 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v) => PAD.t + innerH - (v / max) * innerH;
  const line = (key) => points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');
  const labelStep = Math.max(1, Math.ceil(n / 12));
  const showDots = n <= 45;
  const allZero = points.every((p) => p.received === 0 && p.completed === 0);

  const onMove = (e) => {
    const box = wrapRef.current.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = n === 1 ? 0 : Math.round(((px - PAD.l) / innerW) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const hp = hover !== null ? points[hover] : null;
  const leftPct = hover !== null ? (x(hover) / W) * 100 : 0;

  return (
    <div className="ds-chart-wrap" ref={wrapRef} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="ds-svg" role="img" aria-label={`기간별 민원 접수 및 처리 추이, 총 ${n}개 구간`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#cfd6df' : '#eef0f3'} strokeWidth="1" />
            <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#8a94a3">{fmtNum(t)}</text>
          </g>
        ))}
        {points.map((p, i) => (i % labelStep === 0 || i === n - 1) && (
          <text key={p.key} x={x(i)} y={H - 10} textAnchor="middle" fontSize="11" fill="#8a94a3">{p.label}</text>
        ))}
        <path d={line('received')} fill="none" stroke="#1555a4" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <path d={line('completed')} fill="none" stroke="#22c55e" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {showDots && points.map((p, i) => (
          <g key={`d${p.key}`}>
            <circle cx={x(i)} cy={y(p.received)} r="3" fill="#fff" stroke="#1555a4" strokeWidth="2" />
            <circle cx={x(i)} cy={y(p.completed)} r="3" fill="#fff" stroke="#22c55e" strokeWidth="2" />
          </g>
        ))}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={PAD.t + innerH} stroke="#9aa3b0" strokeDasharray="4 3" strokeWidth="1" />
            <circle cx={x(hover)} cy={y(hp.received)} r="5" fill="#1555a4" />
            <circle cx={x(hover)} cy={y(hp.completed)} r="5" fill="#22c55e" />
          </g>
        )}
      </svg>
      {allZero && <div className="ds-chart-note">조회 기간에 접수·처리된 민원이 없습니다 (0건)</div>}
      {hp && (
        <div className="ds-tip" style={{ left: `${leftPct}%`, transform: `translateX(${leftPct > 70 ? '-105%' : '12px'})` }}>
          <div className="ds-tip-title">{hp.label}</div>
          <div className="ds-tip-row"><i style={{ background: '#1555a4' }} />접수 <strong>{fmtNum(hp.received)}건</strong></div>
          <div className="ds-tip-row"><i style={{ background: '#22c55e' }} />처리 완료 <strong>{fmtNum(hp.completed)}건</strong></div>
        </div>
      )}
    </div>
  );
}
