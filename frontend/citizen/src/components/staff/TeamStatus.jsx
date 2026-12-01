import { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch, describeError, WORK_STATUS_META, formatDateLabel } from '../../utils/staffApi';
import Avatar from './Avatar';
import TeamMemberModal from './TeamMemberModal';
import '../../styles/teamStatus.css';

const COUNT_CARDS = ['working', 'trip', 'leave'];

// 캘린더에서 선택한 날짜의 부서원 근무 현황 (소속 부서 민원 담당자만, 부서 관리자 화면)
export default function TeamStatus({ date, deptName }) {
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [memberId, setMemberId] = useState(null);
  const reqId = useRef(0);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    setState((p) => ({ ...p, loading: true, error: '' }));
    try {
      const data = await apiFetch(`/work-status?date=${date}`);
      if (id === reqId.current) setState({ loading: false, error: '', data });
    } catch (e) {
      if (id === reqId.current) setState((p) => ({ data: p.data, loading: false, error: describeError(e) }));
    }
  }, [date]);

  useEffect(() => { load(); }, [load]);

  const data = state.data;
  const officers = data?.officers || [];
  const member = officers.find((o) => o.id === memberId) || null;
  const openMember = (m) => setMemberId(m.id);

  return (
    <div className="s-card ts-card">
      <div className="ts-inner">
        <div className="ts-head">
          <span className="ts-title">부서원 근무 현황</span>
          <span className="ts-date">{formatDateLabel(date)}</span>
        </div>

        <div className="ts-counts">
          {COUNT_CARDS.map((key) => {
            const meta = WORK_STATUS_META[key];
            return (
              <div key={key} className="ts-count" style={{ background: meta.bg }}>
                <div className="ts-count-label" style={{ color: meta.color }}>{meta.label}</div>
                <div className="ts-count-num" style={{ color: meta.color }}>
                  {data ? data.counts[key] : '-'}<span>명</span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="ts-unreg">{data ? `미등록 ${data.counts.unregistered}명 · 전체 ${officers.length}명` : ' '}</div>

        <div className="ts-list">
          {state.loading && !data ? (
            <div className="ts-empty">불러오는 중...</div>
          ) : state.error && !data ? (
            <div className="ts-empty ts-error">
              근무 현황을 불러오지 못했습니다. {state.error}
              <button type="button" className="ts-link" onClick={load}>다시 시도</button>
            </div>
          ) : officers.length === 0 ? (
            <div className="ts-empty">소속 부서에 등록된 담당자가 없습니다.</div>
          ) : (
            officers.map((o) => {
              const meta = WORK_STATUS_META[o.status || 'none'];
              return (
                <div key={o.id} className="ts-row">
                  <Avatar name={o.username} src={o.profile_image_url} size={34} />
                  <div className="ts-row-main">
                    <button type="button" className="ts-name" onClick={() => openMember(o)} title={`${o.username} 프로필 보기`}>{o.username}</button>
                    <div className="ts-role">민원 담당자</div>
                  </div>
                  <button
                    type="button"
                    className="ts-badge"
                    style={{ color: meta.color, background: meta.bg }}
                    onClick={() => openMember(o)}
                    title={o.memo || '근무 상태 등록·수정'}
                  >
                    {meta.label}
                  </button>
                </div>
              );
            })
          )}
        </div>
        {state.error && data && <div className="ts-error ts-foot">최신 정보를 불러오지 못했습니다. {state.error}</div>}
      </div>

      {member && (
        <TeamMemberModal
          member={member}
          date={date}
          deptName={deptName}
          onClose={() => setMemberId(null)}
          onChanged={load}
        />
      )}
    </div>
  );
}
