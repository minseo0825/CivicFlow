import { useState } from 'react';
import { fmtNum, fmtPct } from './statsFormat';

export const CATEGORY_COLORS = ['#1555a4', '#4a9eff', '#22c55e', '#f59e0b', '#8b5cf6', '#e23b45', '#14b8a6', '#6b7280'];
const R = 62;
const SW = 22;
const C = 2 * Math.PI * R;

// 민원 유형별 발생 비중 도넛 차트 (유형별 건수·비율, 가장 많은 유형 강조)
export default function CategoryDonut({ categories, total }) {
  const [active, setActive] = useState(null);
  if (!categories.length) return <div className="ds-empty">조회 기간에 접수된 민원이 없습니다 (0건)</div>;
  const top = categories[0];
  let offset = 0;
  const arcs = categories.map((c, i) => {
    const len = (c.count / total) * C;
    const arc = { ...c, color: CATEGORY_COLORS[i % CATEGORY_COLORS.length], dash: `${len} ${C - len}`, off: -offset };
    offset += len;
    return arc;
  });
  const shown = active !== null ? arcs[active] : null;

  return (
    <div className="ds-donut">
      <div className="ds-donut-top">가장 많이 접수된 유형: <strong>{top.name}</strong> {fmtNum(top.count)}건 ({fmtPct(top.pct, 1)})</div>
      <div className="ds-donut-body">
        <svg viewBox="0 0 160 160" className="ds-donut-svg" role="img" aria-label={`민원 유형별 비중, 가장 많은 유형 ${top.name}`}>
          <circle cx="80" cy="80" r={R} fill="none" stroke="#f0f2f5" strokeWidth={SW} />
          {arcs.map((a, i) => (
            <circle
              key={a.name} cx="80" cy="80" r={R} fill="none" stroke={a.color} strokeWidth={active === i ? SW + 4 : SW}
              strokeDasharray={a.dash} strokeDashoffset={a.off} transform="rotate(-90 80 80)"
              onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} style={{ cursor: 'pointer', transition: 'stroke-width .12s' }}
            />
          ))}
          <text x="80" y={shown ? 74 : 76} textAnchor="middle" fontSize={shown ? 12 : 11} fill="#6b7a8d">{shown ? shown.name : '전체'}</text>
          <text x="80" y={shown ? 94 : 96} textAnchor="middle" fontSize="20" fontWeight="800" fill="#172238">{shown ? fmtNum(shown.count) : fmtNum(total)}</text>
        </svg>
        <ul className="ds-legend">
          {arcs.map((a, i) => (
            <li key={a.name} className={active === i ? 'on' : ''} onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}>
              <i style={{ background: a.color }} />
              <span className="ds-legend-name" title={a.name}>{a.name}</span>
              <span className="ds-legend-val">{fmtNum(a.count)}건</span>
              <span className="ds-legend-pct">{fmtPct(a.pct, 1)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
