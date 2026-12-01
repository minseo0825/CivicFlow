import { fmtNum, fmtPct } from './statsFormat';

// 담당자별 업무량 비교 가로 막대그래프 (배정 건수 vs 처리 완료 건수, 업무 집중 여부 확인)
export default function OfficerBars({ officers, unassigned }) {
  if (!officers.length) return <div className="ds-empty">소속 부서에 등록된 담당자가 없습니다</div>;
  const totalAssigned = officers.reduce((s, o) => s + o.assigned, 0);
  const max = Math.max(1, ...officers.map((o) => o.assigned));
  const sorted = [...officers].sort((a, b) => b.assigned - a.assigned || a.username.localeCompare(b.username, 'ko'));
  const top = sorted[0];

  return (
    <div className="ds-obars">
      <div className="ds-obars-note">
        {totalAssigned === 0
          ? <span>조회 기간에 담당자에게 배정된 민원이 없습니다 (0건)</span>
          : <span>배정 최다 <strong>{top.username}</strong> {fmtNum(top.assigned)}건 (전체 배정의 {fmtPct(top.assigned / totalAssigned, 1)})</span>}
        {unassigned > 0 && <span className="warn">미배정 {fmtNum(unassigned)}건</span>}
      </div>
      <div className="ds-obars-legend"><i style={{ background: '#9ec3f0' }} />배정 건수<i style={{ background: '#22c55e', marginLeft: 12 }} />처리 완료</div>
      <div className="ds-obars-list">
        {sorted.map((o) => (
          <div key={o.id} className="ds-obar" title={`${o.username}: 배정 ${o.assigned}건, 처리 완료 ${o.completed}건`}>
            <div className="ds-obar-name">{o.username}</div>
            <div className="ds-obar-tracks">
              <div className="ds-obar-line"><div className="ds-obar-fill assigned" style={{ width: `${(o.assigned / max) * 100}%` }} /><span>{fmtNum(o.assigned)}</span></div>
              <div className="ds-obar-line"><div className="ds-obar-fill done" style={{ width: `${(o.completed / max) * 100}%` }} /><span>{fmtNum(o.completed)}</span></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
