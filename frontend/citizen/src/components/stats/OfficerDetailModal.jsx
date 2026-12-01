import { useState, useEffect } from 'react';
import Avatar from '../staff/Avatar';
import { apiFetch, describeError } from '../../utils/staffApi';
import { fmtNum, fmtPct, fmtDuration, NO_DATA, STATUS_LABEL, dotDate } from './statsFormat';

const kst = (iso) => {
  if (!iso) return '-';
  const d = new Date(new Date(iso).getTime() + 9 * 3600000);
  return `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`;
};

// 담당자 상세: 선택 기간의 유형별 처리 현황과 배정된 민원 목록
export default function OfficerDetailModal({ officer, range, onClose }) {
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ loading: true, error: '', data: null });
    apiFetch(`/stats/dept/officers/${officer.id}?start=${range.start}&end=${range.end}`)
      .then((data) => { if (!cancelled) setState({ loading: false, error: '', data }); })
      .catch((e) => { if (!cancelled) setState({ loading: false, error: describeError(e), data: null }); });
    return () => { cancelled = true; };
  }, [officer.id, range.start, range.end, attempt]);

  const d = state.data;
  const m = d && d.metrics;

  return (
    <div className="dash-modal-overlay" onClick={onClose}>
      <div className="dash-modal ds-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ds-modal-head">
          <Avatar name={officer.username} src={officer.profile_image_url} size={52} />
          <div className="ds-modal-who">
            <div className="ds-modal-name">{officer.username}</div>
            <div className="ds-modal-sub">민원 담당자 · {officer.email}</div>
            <div className="ds-modal-sub">조회 기간 {dotDate(range.start)} ~ {dotDate(range.end)} 접수 민원 기준</div>
          </div>
          <button type="button" className="ds-modal-close" onClick={onClose} aria-label="닫기">✕</button>
        </div>

        {state.loading ? (
          <div className="ds-empty">불러오는 중...</div>
        ) : state.error ? (
          <div className="ds-empty ds-error">상세 정보를 불러오지 못했습니다. {state.error}
            <button type="button" className="ds-link" onClick={() => setAttempt((a) => a + 1)}>다시 시도</button>
          </div>
        ) : (
          <>
            <div className="ds-modal-metrics">
              <div><span>전체 배정</span><strong>{fmtNum(m.total)}건</strong></div>
              <div><span>처리 완료</span><strong>{fmtNum(m.completed)}건</strong></div>
              <div><span>처리율</span><strong>{fmtPct(m.completionRate)}</strong></div>
              <div><span>평균 처리 기간</span><strong>{fmtDuration(m.avgDurationMs)}</strong></div>
              <div><span>기한 준수율</span><strong>{fmtPct(m.onTimeRate)}</strong></div>
              <div><span>기한 초과</span><strong className={m.overdue > 0 ? 'ds-bad' : ''}>{fmtNum(m.overdue)}건</strong></div>
            </div>

            <div className="ds-modal-title">민원 유형별 처리 현황</div>
            {d.categories.length === 0 ? (
              <div className="ds-empty small">조회 기간에 배정된 민원이 없습니다 (0건)</div>
            ) : (
              <table className="ds-table ds-mini">
                <thead><tr><th className="left">민원 유형</th><th>배정</th><th>처리 완료</th><th>처리 중</th><th>처리 대기</th></tr></thead>
                <tbody>
                  {d.categories.map((c) => (
                    <tr key={c.name}><td className="left">{c.name}</td><td>{fmtNum(c.total)}건</td><td>{fmtNum(c.completed)}건</td><td>{fmtNum(c.processing)}건</td><td>{fmtNum(c.waiting)}건</td></tr>
                  ))}
                </tbody>
              </table>
            )}

            <div className="ds-modal-title">배정된 민원 목록 <span>{fmtNum(d.complaints.length)}건</span></div>
            {d.complaints.length === 0 ? (
              <div className="ds-empty small">배정된 민원이 없습니다 (0건)</div>
            ) : (
              <div className="ds-modal-list">
                <table className="ds-table ds-mini">
                  <thead><tr><th>번호</th><th className="left">제목</th><th>유형</th><th>상태</th><th>접수일</th><th>처리 소요</th></tr></thead>
                  <tbody>
                    {d.complaints.map((c) => (
                      <tr key={c.id}>
                        <td>CF-2026-{String(c.id).padStart(4, '0')}</td>
                        <td className="left ds-title-cell" title={c.title}>{c.title}</td>
                        <td>{c.category}</td>
                        <td><span className={`ds-badge s-${c.status}`}>{STATUS_LABEL[c.status] || c.status}</span>{c.overdue && <span className="ds-badge overdue">기한 초과</span>}</td>
                        <td>{kst(c.created_at)}</td>
                        <td>{c.status === 'COMPLETED' ? (c.durationMs === null ? NO_DATA : fmtDuration(c.durationMs)) : '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
