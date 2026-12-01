import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { API_BASE_URL as BASE_URL } from '../../config/api';
import ScheduleCalendar from '../../components/staff/ScheduleCalendar';
import AdminScheduleModal from '../../components/staff/AdminScheduleModal';
import TeamStatus from '../../components/staff/TeamStatus';
import Avatar from '../../components/staff/Avatar';

const getToken = () => sessionStorage.getItem('civicflow_token');

// API 호출 후 성공 시 응답 본문을, 실패 시 상태 코드가 담긴 에러를 던진다
async function apiFetch(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}`, ...options.headers },
  });
  let body = null;
  try { body = await res.json(); } catch (e) { body = null; }
  if (!res.ok) {
    const err = new Error(body?.message || `요청 실패 (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return body;
}

// 에러를 사용자에게 보여줄 한국어 문구로 변환한다
const describeError = (e) => {
  if (e instanceof TypeError) return '서버에 연결할 수 없습니다.';
  if (e.status === 404) return '서버에 해당 API가 없습니다 (404).';
  if (e.status === 401 || e.status === 403) return '로그인 또는 권한을 확인해주세요.';
  return e.message || '요청에 실패했습니다.';
};

// API 응답을 로딩/오류/데이터 상태로 나누어 관리하는 훅 (오류 시 이전 데이터는 유지)
function useApi(loader, deps) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const load = useCallback(async () => {
    setState((p) => ({ ...p, loading: true, error: '' }));
    try {
      setState({ data: await loader(), error: '', loading: false });
    } catch (e) {
      setState((p) => ({ data: p.data, error: describeError(e), loading: false }));
    }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

const pad = (n) => String(n).padStart(2, '0');
const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (s) => s.schedule_date?.split('T')[0] || s.schedule_date;
const complaintCode = (id) => `CF-2026-${String(id).padStart(4, '0')}`;
const relTime = (isoStr) => {
  const diff = Date.now() - new Date(isoStr).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return '방금 전';
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
};

const PRIORITY_MAP = {
  normal:    { label: '일반', color: '#6b7280', bg: '#f3f4f6' },
  important: { label: '중요', color: '#d97706', bg: '#fef3c7' },
  urgent:    { label: '긴급', color: '#e23b45', bg: '#fef2f2' },
};

const STATUS_MAP = {
  unread:      { label: '미확인',    color: '#e23b45' },
  read:        { label: '확인 완료', color: '#1555a4' },
  in_progress: { label: '업무 진행', color: '#f59e0b' },
  completed:   { label: '업무 완료', color: '#22c55e' },
};

function WorkNotiModal({ officers, officersError, officersLoading, deptName, complaints, onSend, onClose }) {
  const [form, setForm] = useState({
    title: '', content: '', complaint_id: '', due_date: '', priority: 'normal',
    recipient_type: 'individual', recipient_ids: [],
  });
  const [complaintSearch, setComplaintSearch] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  // 민원번호(CF-2026-0001 또는 숫자) 또는 제목으로 검색하고, 이미 선택한 민원이면 목록을 숨긴다
  const keyword = complaintSearch.trim().toLowerCase();
  const keywordNum = keyword.replace(/^cf-\d{4}-0*/, '');
  const filteredComplaints = form.complaint_id ? [] : complaints.filter(c =>
    c.title?.toLowerCase().includes(keyword) ||
    complaintCode(c.id).toLowerCase().includes(keyword) ||
    (keywordNum !== '' && String(c.id) === keywordNum)
  ).slice(0, 10);

  const handleRecipient = (id) => {
    setForm(f => ({
      ...f,
      recipient_ids: f.recipient_ids.includes(id)
        ? f.recipient_ids.filter(r => r !== id)
        : [...f.recipient_ids, id]
    }));
  };

  const handleSend = async () => {
    if (!form.title.trim()) return setError('업무 제목을 입력해주세요.');
    if (!form.content.trim()) return setError('업무 내용을 입력해주세요.');
    const ids = form.recipient_type === 'all' ? officers.map(o => o.id) : form.recipient_ids;
    if (ids.length === 0) return setError('수신 대상을 선택해주세요.');
    setSending(true);
    setError('');
    try {
      await onSend({ ...form, complaint_id: form.complaint_id || null, recipient_ids: ids });
      onClose();
    } catch (e) {
      setError(`발송에 실패했습니다. ${describeError(e)}`);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="dash-modal-overlay" onClick={onClose}>
      <div className="dash-modal" style={{ width: 520, maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
        <div className="dash-modal-title">+ 업무 알림 작성</div>

        <div className="sf-fg">
          <label>수신 대상 <span className="req">*</span></label>
          <div style={{ display: 'flex', gap: 8 }}>
            {[
              { val: 'individual', label: '개별 담당자' },
              { val: 'multiple',   label: '복수 담당자' },
              { val: 'all',        label: '부서 전체' },
            ].map(opt => (
              <button key={opt.val}
                onClick={() => setForm(f => ({ ...f, recipient_type: opt.val, recipient_ids: [] }))}
                style={{
                  padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: 700,
                  border: '1px solid', cursor: 'pointer', fontFamily: 'inherit',
                  background: form.recipient_type === opt.val ? '#1555a4' : '#fff',
                  color: form.recipient_type === opt.val ? '#fff' : '#374151',
                  borderColor: form.recipient_type === opt.val ? '#1555a4' : '#d1d5db',
                }}
              >{opt.label}</button>
            ))}
          </div>
        </div>

        {form.recipient_type !== 'all' && (
          <div className="sf-fg">
            <label>담당자 선택 <span className="req">*</span></label>
            <div role="listbox" aria-multiselectable={form.recipient_type === 'multiple'} style={{ maxHeight: 208, overflowY: 'auto', border: '1px solid #e2e6ec', borderRadius: 6, background: '#fff' }}>
              {officersLoading ? (
                <div style={{ padding: 14, fontSize: 12, color: '#9ca3af', textAlign: 'center' }}>담당자 목록을 불러오는 중...</div>
              ) : officersError ? (
                <div style={{ padding: 14, fontSize: 12, color: '#e23b45', textAlign: 'center' }}>담당자 목록을 불러오지 못했습니다. {officersError}</div>
              ) : officers.length === 0 ? (
                <div style={{ padding: 14, fontSize: 12, color: '#9ca3af', textAlign: 'center' }}>소속 부서 담당자가 없습니다.</div>
              ) : officers.map(o => {
                const checked = form.recipient_ids.includes(o.id);
                const pick = () => {
                  if (form.recipient_type === 'individual') setForm(f => ({ ...f, recipient_ids: [o.id] }));
                  else handleRecipient(o.id);
                };
                return (
                  <div
                    key={o.id}
                    role="option"
                    aria-selected={checked}
                    tabIndex={0}
                    onClick={pick}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10, height: 52, padding: '0 12px', boxSizing: 'border-box',
                      borderBottom: '1px solid #f0f2f5', cursor: 'pointer', background: checked ? '#eef4fc' : '#fff', transition: 'background .12s',
                    }}
                  >
                    <input
                      type={form.recipient_type === 'individual' ? 'radio' : 'checkbox'}
                      checked={checked}
                      onChange={() => {}}
                      tabIndex={-1}
                      aria-hidden="true"
                      style={{ width: 16, height: 16, minWidth: 16, margin: 0, padding: 0, border: 'none', background: 'none', flex: 'none', accentColor: '#172238', cursor: 'pointer' }}
                    />
                    <Avatar name={o.username} src={o.profile_image_url} size={32} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#172238', lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{o.username}</div>
                      <div style={{ fontSize: 11, color: '#778090', lineHeight: 1.3, marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{o.email}</div>
                    </div>
                    <div style={{ flex: 'none', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ fontSize: 11, color: '#6b7a8d', lineHeight: 1.3 }}>민원 담당자</div>
                      {(o.dept_name || deptName) && <div style={{ fontSize: 11, color: '#778090', lineHeight: 1.3, marginTop: 1 }}>{o.dept_name || deptName}</div>}
                    </div>
                  </div>
                );
              })}
            </div>
            <div style={{ fontSize: 11, color: '#778090', marginTop: 4 }}>선택된 담당자 {form.recipient_ids.length}명</div>
          </div>
        )}
        {form.recipient_type === 'all' && (
          <div style={{ fontSize: 12, color: '#1555a4', marginBottom: 12, padding: '6px 10px', background: '#e8f0fb', borderRadius: 6 }}>
            소속 부서 담당자 {officers.length}명 전체에게 발송됩니다.
          </div>
        )}

        <div className="sf-fg">
          <label>업무 제목 <span className="req">*</span></label>
          <input type="text" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="업무 제목을 입력하세요" />
        </div>

        <div className="sf-fg">
          <label>업무 내용 <span className="req">*</span></label>
          <textarea value={form.content} onChange={e => setForm(f => ({ ...f, content: e.target.value }))} placeholder="업무 내용을 입력하세요" rows={4} />
        </div>

        <div className="sf-fg">
          <label>관련 민원 (선택)</label>
          <input type="text" value={complaintSearch}
            onChange={e => { setComplaintSearch(e.target.value); setForm(f => ({ ...f, complaint_id: '' })); }}
            placeholder="민원 번호 또는 제목으로 검색" />
          {complaintSearch && !form.complaint_id && (
            <div style={{ border: '1px solid #e2e6ec', borderRadius: 6, maxHeight: 120, overflowY: 'auto', marginTop: 4 }}>
              {filteredComplaints.length === 0 ? (
                <div style={{ padding: '8px 12px', fontSize: 12, color: '#9ca3af' }}>검색 결과 없음</div>
              ) : filteredComplaints.map(c => (
                <div key={c.id}
                  onClick={() => { setForm(f => ({ ...f, complaint_id: c.id })); setComplaintSearch(`${complaintCode(c.id)} ${c.title}`); }}
                  style={{ padding: '8px 12px', fontSize: 12, cursor: 'pointer', borderBottom: '1px solid #f0f2f5' }}
                >
                  {complaintCode(c.id)} — {c.title}
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="sf-fg">
            <label>처리 기한</label>
            <input type="date" value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))} />
          </div>
          <div className="sf-fg">
            <label>중요도</label>
            <select value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value }))}>
              <option value="normal">일반</option>
              <option value="important">중요</option>
              <option value="urgent">긴급</option>
            </select>
          </div>
        </div>

        {error && <div style={{ fontSize: 12, color: '#e23b45', marginBottom: 8 }}>{error}</div>}

        <div className="dash-modal-footer">
          <button className="sf-btn-cancel" onClick={onClose} disabled={sending}>취소</button>
          <button className="sf-btn-ok" onClick={handleSend} disabled={sending}>
            {sending ? '발송 중...' : '업무 알림 발송'}
          </button>
        </div>
      </div>
    </div>
  );
}

function WorkNotiDetailModal({ noti, onClose }) {
  if (!noti) return null;
  const p = PRIORITY_MAP[noti.priority] || PRIORITY_MAP.normal;
  const completedCount = noti.recipients?.filter(r => r.status === 'completed').length || 0;
  const totalCount = noti.recipients?.length || 0;
  return (
    <div className="dash-modal-overlay" onClick={onClose}>
      <div className="dash-modal" style={{ width: 480, maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <span style={{ background: p.bg, color: p.color, fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 4 }}>{p.label}</span>
          <div className="dash-modal-title" style={{ margin: 0 }}>{noti.title}</div>
        </div>
        <div style={{ fontSize: 13, color: '#374151', lineHeight: 1.8, background: '#f7f8fa', borderRadius: 8, padding: '12px 14px', marginBottom: 14 }}>
          {noti.content}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12, color: '#778090', marginBottom: 14 }}>
          {noti.due_date && <div>처리 기한: <strong style={{ color: '#172238' }}>{noti.due_date?.split('T')[0]}</strong></div>}
          {noti.complaint_title && <div>관련 민원: <strong style={{ color: '#1555a4' }}>{noti.complaint_title}</strong></div>}
          <div>발송: <strong style={{ color: '#172238' }}>{relTime(noti.created_at)}</strong></div>
          <div>완료율: <strong style={{ color: '#22c55e' }}>{totalCount > 0 ? Math.round((completedCount/totalCount)*100) : 0}%</strong></div>
        </div>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>담당자별 진행 상태</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
          {noti.recipients?.map(r => {
            const st = STATUS_MAP[r.status] || STATUS_MAP.unread;
            return (
              <div key={r.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', border: '1px solid #e2e6ec', borderRadius: 7 }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>{r.recipient_name}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: st.color }}>{st.label}</span>
              </div>
            );
          })}
        </div>
        <div className="dash-modal-footer">
          <button className="sf-btn-cancel" onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  );
}

export default function ManagerDash({ setPage }) {
  const { user } = useAuth();

  const today = new Date();
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth() + 1);
  const [selectedDate, setSelectedDate] = useState(fmtDate(today));
  const [showWriteModal, setShowWriteModal] = useState(false);
  const [detailNoti, setDetailNoti] = useState(null);
  const [activeNotiTab, setActiveNotiTab] = useState('sent');
  const [scheduleModal, setScheduleModal] = useState(null);

  // 기존 민원 관리·담당자 관리 페이지와 동일한 API(/complaints, /auth/users)를 사용한다
  const complaintsApi = useApi(() => apiFetch('/complaints'), []);
  const usersApi = useApi(() => apiFetch('/auth/users'), []);
  const schedulesApi = useApi(() => apiFetch(`/schedules?year=${calYear}&month=${calMonth}`), [calYear, calMonth]);
  const sentApi = useApi(() => apiFetch('/work-notifications/sent'), []);
  const receivedApi = useApi(() => apiFetch('/notifications'), []);

  // 받은 알림 열기: 읽음 처리하고 채팅 초대면 팀 채팅으로 이동한다
  const openReceived = async (noti) => {
    if (!noti.is_read) {
      try {
        await apiFetch(`/notifications/${noti.id}/read`, { method: 'PATCH' });
        await receivedApi.reload();
      } catch (e) { /* 읽음 처리 실패는 이동을 막지 않는다 */ }
    }
    if (noti.noti_type === 'chat_invite') setPage('chat');
  };

  const me = (usersApi.data || []).find(u => String(u.id) === String(user?.id));
  const deptId = me?.department_id ?? user?.department_id ?? null;
  const deptName = me?.dept_name || '';
  const sameDept = (id) => deptId != null && id != null && Number(id) === Number(deptId);

  // 부서 민원 판정: 확정된 부서 > 배정된 담당자의 부서 > AI 추천 부서 순으로 우선한다
  const officerDeptById = new Map((usersApi.data || []).filter(u => u.role === 'OFFICER').map(u => [Number(u.id), u.department_id]));
  const belongsToMyDept = (c) => {
    if (c.department_id != null) return sameDept(c.department_id);
    if (c.assigned_to != null && officerDeptById.get(Number(c.assigned_to)) != null) {
      return sameDept(officerDeptById.get(Number(c.assigned_to)));
    }
    return deptName !== '' && c.ai_department === deptName;
  };
  const deptComplaints = (complaintsApi.data || []).filter(belongsToMyDept);
  const officers = (usersApi.data || []).filter(u => u.role === 'OFFICER' && sameDept(u.department_id));
  const schedules = schedulesApi.data || [];
  const sentNotis = sentApi.data || [];

  const baseLoading = (complaintsApi.loading && !complaintsApi.data) || (usersApi.loading && !usersApi.data);
  const baseError = (!complaintsApi.data && complaintsApi.error) || (!usersApi.data && usersApi.error) || '';
  const noDept = !baseLoading && !baseError && deptId == null;
  const statsReady = !baseLoading && !baseError && !noDept;

  const monthOf = (offset) => {
    const d = new Date(today.getFullYear(), today.getMonth() - offset, 1);
    return deptComplaints.filter(c => {
      const cd = new Date(c.created_at);
      return cd.getFullYear() === d.getFullYear() && cd.getMonth() === d.getMonth();
    }).length;
  };
  const lastMonthCnt = monthOf(1);
  const stats = {
    total: deptComplaints.length,
    completed: deptComplaints.filter(c => c.status === 'COMPLETED').length,
    processing: deptComplaints.filter(c => c.status === 'PROCESSING').length,
    unassigned: deptComplaints.filter(c => !c.assigned_to && c.status !== 'COMPLETED').length,
    changeRate: lastMonthCnt > 0 ? Math.round(((monthOf(0) - lastMonthCnt) / lastMonthCnt) * 100) : 0,
    officers: officers.map(o => {
      const mine = deptComplaints.filter(c => c.assigned_to === o.id);
      return {
        id: o.id, username: o.username, total: mine.length,
        completed: mine.filter(c => c.status === 'COMPLETED').length,
        processing: mine.filter(c => c.status === 'PROCESSING').length,
      };
    }),
  };
  const baseMessage = baseLoading ? '불러오는 중...' : baseError || (noDept ? '소속 부서가 지정되지 않은 계정입니다.' : '');
  const cardVal = (v) => (statsReady ? v : baseLoading ? '…' : '-');

  const handleSendWorkNoti = async (form) => {
    await apiFetch('/work-notifications', { method: 'POST', body: JSON.stringify(form) });
    await sentApi.reload();
  };

  const openDetail = async (id) => {
    try {
      setDetailNoti(await apiFetch(`/work-notifications/${id}`));
    } catch (e) {
      alert(`알림 상세를 불러오지 못했습니다. ${describeError(e)}`);
    }
  };

  const openAddModal = () => setScheduleModal({
    mode: 'add', editingId: null,
    initial: { title: '', schedule_date: selectedDate, schedule_type: 'task', memo: '', complaint_id: '', complaint_title: '', target: 'self', assignee_ids: [], notify: true },
  });

  const openEditModal = (item) => setScheduleModal({
    mode: 'edit', editingId: item.group_id || item.id,
    initial: {
      title: item.title, schedule_date: dateOf(item), schedule_type: item.schedule_type, memo: item.memo || '',
      complaint_id: item.complaint_id || '', complaint_title: item.complaint_title || '',
      target: item.group_id ? ((item.assignees || []).length > 1 ? 'multiple' : 'individual') : 'self',
      assignee_ids: (item.assignees || []).map((a) => a.id), notify: false,
    },
  });

  const handleSaveSchedule = async (payload) => {
    const isEdit = scheduleModal.mode === 'edit';
    await apiFetch(isEdit ? `/schedules/${scheduleModal.editingId}` : '/schedules', {
      method: isEdit ? 'PATCH' : 'POST',
      body: JSON.stringify(payload),
    });
    await schedulesApi.reload();
    setScheduleModal(null);
  };

  const handleDeleteSchedule = async () => {
    await apiFetch(`/schedules/${scheduleModal.editingId}`, { method: 'DELETE' });
    await schedulesApi.reload();
    setScheduleModal(null);
  };

  const handleDeleteScheduleItem = async (item) => {
    const who = item.assignees ? ` (담당자 ${item.assignees.length}명에게서 함께 삭제됩니다)` : '';
    if (!window.confirm(`'${item.title}' 일정을 삭제할까요?${who}`)) return;
    try {
      await apiFetch(`/schedules/${item.group_id || item.id}`, { method: 'DELETE' });
      await schedulesApi.reload();
    } catch (e) {
      alert(`일정을 삭제하지 못했습니다. ${describeError(e)}`);
    }
  };

  return (
    <div className="staff-dash-wrap">
      <div className="dash-page-header">
        <div>
          <div className="s-dash-title">부서 관리자 대시보드</div>
          <div className="s-dash-desc">소속 부서의 민원 현황과 담당자 업무를 관리하세요.</div>
        </div>
        <div className="dash-today-label">
          {today.getFullYear()}년 {pad(today.getMonth()+1)}월 {pad(today.getDate())}일 ({['일','월','화','수','목','금','토'][today.getDay()]})
        </div>
      </div>

      {/* ① 통계 카드 */}
      {(baseError || noDept) && (
        <div style={{ fontSize: 12, color: '#e23b45', marginBottom: 10 }}>
          {baseError ? `민원·담당자 데이터를 불러오지 못했습니다. ${baseError}` : baseMessage}
          {baseError && (
            <a onClick={() => { complaintsApi.reload(); usersApi.reload(); }} style={{ cursor: 'pointer', marginLeft: 8, textDecoration: 'underline' }}>다시 시도</a>
          )}
        </div>
      )}
      <div className="s-stat-row">
        {[
          { label: '부서 전체 민원', val: stats.total,      cls: 'c1', sub: stats.changeRate !== 0 ? `전월 대비 ${stats.changeRate > 0 ? '▲' : '▼'} ${Math.abs(stats.changeRate)}%` : '전월 대비 변동 없음', page: 'all-list' },
          { label: '처리 완료',     val: stats.completed,  cls: 'c2', sub: `처리 완료율 ${stats.total > 0 ? Math.round((stats.completed/stats.total)*100) : 0}%`, page: 'all-list' },
          { label: '처리 중',       val: stats.processing, cls: 'c3', sub: `처리 중인 민원`, page: 'all-list' },
          { label: '미배정 민원',   val: stats.unassigned, cls: 'c4', sub: `신규 접수 ${stats.unassigned}건`, page: 'assign' },
        ].map(card => (
          <div key={card.label} className={`s-stat ${card.cls} stat-clickable`} onClick={() => setPage(card.page)}>
            <div className="st-label">{card.label}</div>
            <div><span className="st-val">{cardVal(card.val)}</span>{statsReady && <span className="st-unit">건</span>}</div>
            <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4 }}>{statsReady ? card.sub : (baseLoading ? '불러오는 중...' : '데이터를 불러오지 못했습니다')}</div>
          </div>
        ))}
      </div>

      {/* ② 중단 */}
      <div className="dash-mid-row">
        <div className="s-card dash-cal-card">
          <ScheduleCalendar
            title="부서 민원 처리 일정"
            schedules={schedules}
            loading={schedulesApi.loading}
            error={schedulesApi.error}
            onRetry={schedulesApi.reload}
            year={calYear}
            month={calMonth}
            onPrev={() => { if (calMonth === 1) { setCalYear(y => y - 1); setCalMonth(12); } else setCalMonth(m => m - 1); }}
            onNext={() => { if (calMonth === 12) { setCalYear(y => y + 1); setCalMonth(1); } else setCalMonth(m => m + 1); }}
            onToday={() => { const t = new Date(); setCalYear(t.getFullYear()); setCalMonth(t.getMonth() + 1); setSelectedDate(fmtDate(t)); }}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            onAdd={openAddModal}
            onEdit={openEditModal}
            onDelete={handleDeleteScheduleItem}
          />
        </div>

        <TeamStatus date={selectedDate} deptName={deptName} />
      </div>

      {/* ④⑤ 하단 */}
      <div className="dash-bot-row">
        <div className="s-card">
          <div className="s-card-title">
            <span>담당자별 업무 현황</span>
            <a onClick={() => setPage('team')} style={{cursor:'pointer'}}>전체보기 ›</a>
          </div>
          <table className="s-mini-tbl">
            <thead>
              <tr><th>담당자</th><th>배정 민원</th><th>처리 완료</th><th>처리 중</th><th>업무 진행률</th></tr>
            </thead>
            <tbody>
              {!statsReady ? (
                <tr><td colSpan="5" style={{textAlign:'center',padding:'24px',color: baseLoading ? '#9ca3af' : '#e23b45'}}>
                  {baseLoading ? '불러오는 중...' : `담당자 데이터를 불러오지 못했습니다. ${baseMessage}`}
                </td></tr>
              ) : stats.officers.length === 0 ? (
                <tr><td colSpan="5" style={{textAlign:'center',padding:'24px',color:'#9ca3af'}}>소속 부서에 등록된 담당자가 없습니다.</td></tr>
              ) : stats.officers.map(o => {
                const rate = o.total > 0 ? Math.round((o.completed / o.total) * 100) : 0;
                return (
                  <tr key={o.id} style={{cursor:'pointer'}} onClick={() => setPage('team')}>
                    <td style={{fontWeight:600}}>{o.username}</td>
                    <td>{o.total}건</td>
                    <td>{o.completed}건</td>
                    <td>{o.processing}건</td>
                    <td>
                      <div style={{display:'flex',alignItems:'center',gap:8}}>
                        <div style={{flex:1,height:6,background:'#e2e6ec',borderRadius:3,overflow:'hidden'}}>
                          <div style={{width:`${rate}%`,height:'100%',background:'#1555a4',borderRadius:3}}/>
                        </div>
                        <span style={{fontSize:11,fontWeight:700,color:'#1555a4',minWidth:32}}>{rate}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="s-card">
          <div className="s-card-title">
            <span>업무 알림</span>
            <button
              onClick={() => setShowWriteModal(true)}
              style={{fontSize:12,fontWeight:700,color:'#fff',background:'#172238',border:'none',borderRadius:6,padding:'4px 12px',cursor:'pointer',fontFamily:'inherit'}}
            >+ 업무 알림 작성</button>
          </div>

          <div style={{display:'flex',gap:0,marginBottom:12,borderBottom:'1px solid #e2e6ec'}}>
            {[{val:'sent',label:'보낸 알림'},{val:'received',label:'받은 알림'}].map(tab => (
              <button key={tab.val} onClick={() => setActiveNotiTab(tab.val)}
                style={{padding:'6px 16px',fontSize:12,fontWeight:700,cursor:'pointer',fontFamily:'inherit',
                  border:'none',borderBottom:activeNotiTab===tab.val?'2px solid #1555a4':'2px solid transparent',
                  background:'none',color:activeNotiTab===tab.val?'#1555a4':'#9ca3af'}}
              >{tab.label}</button>
            ))}
          </div>

          {activeNotiTab === 'sent' ? (
            <div className="noti-list">
              {sentApi.loading && !sentApi.data ? (
                <div style={{padding:'24px 0',textAlign:'center',color:'#9ca3af',fontSize:13}}>불러오는 중...</div>
              ) : sentApi.error ? (
                <div style={{padding:'24px 0',textAlign:'center',color:'#e23b45',fontSize:13}}>
                  보낸 알림을 불러오지 못했습니다. {sentApi.error}
                  <a onClick={sentApi.reload} style={{cursor:'pointer',marginLeft:8,textDecoration:'underline'}}>다시 시도</a>
                </div>
              ) : sentNotis.length === 0 ? (
                <div style={{padding:'24px 0',textAlign:'center',color:'#9ca3af',fontSize:13}}>보낸 알림이 없습니다.</div>
              ) : sentNotis.slice(0,5).map(n => {
                const p = PRIORITY_MAP[n.priority] || PRIORITY_MAP.normal;
                const isOverdue = n.due_date && new Date(n.due_date) < today;
                return (
                  <div key={n.id} className="noti-item" onClick={() => openDetail(n.id)}>
                    <div className="noti-body">
                      <div className="noti-title">
                        <span style={{background:p.bg,color:p.color,fontSize:10,fontWeight:700,padding:'2px 6px',borderRadius:3,marginRight:6}}>{p.label}</span>
                        {n.title}
                        {isOverdue && <span style={{color:'#e23b45',fontSize:10,marginLeft:6}}>기한 초과</span>}
                      </div>
                      <div className="noti-desc">
                        완료 {n.completed_count || 0}/{n.total_recipients || 0}명 · 미확인 {n.unread_count || 0}명
                      </div>
                      <div className="noti-time">{relTime(n.created_at)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="noti-list">
              {receivedApi.loading && !receivedApi.data ? (
                <div style={{padding:'24px 0',textAlign:'center',color:'#9ca3af',fontSize:13}}>불러오는 중...</div>
              ) : receivedApi.error ? (
                <div style={{padding:'24px 0',textAlign:'center',color:'#e23b45',fontSize:13}}>
                  받은 알림을 불러오지 못했습니다. {receivedApi.error}
                  <a onClick={receivedApi.reload} style={{cursor:'pointer',marginLeft:8,textDecoration:'underline'}}>다시 시도</a>
                </div>
              ) : (receivedApi.data || []).length === 0 ? (
                <div style={{padding:'24px 0',textAlign:'center',color:'#9ca3af',fontSize:13}}>받은 알림이 없습니다.</div>
              ) : receivedApi.data.slice(0,5).map(n => (
                <div key={n.id} className={`noti-item${n.is_read ? '' : ' unread'}`} onClick={() => openReceived(n)}>
                  <div className="noti-body">
                    <div className="noti-title">{n.title}</div>
                    <div className="noti-desc">{n.body}</div>
                    <div className="noti-time">{relTime(n.created_at)}</div>
                  </div>
                  {!n.is_read && <span className="noti-unread-dot" />}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {showWriteModal && (
        <WorkNotiModal
          officers={officers}
          officersLoading={usersApi.loading && !usersApi.data}
          officersError={usersApi.error || (noDept ? '소속 부서가 지정되지 않은 계정입니다.' : '')}
          deptName={deptName}
          complaints={deptComplaints}
          onSend={handleSendWorkNoti}
          onClose={() => setShowWriteModal(false)}
        />
      )}
      {scheduleModal && (
        <AdminScheduleModal
          mode={scheduleModal.mode}
          initial={scheduleModal.initial}
          officers={officers}
          complaints={deptComplaints}
          onSave={handleSaveSchedule}
          onDelete={handleDeleteSchedule}
          onClose={() => setScheduleModal(null)}
        />
      )}
      {detailNoti && (
        <WorkNotiDetailModal noti={detailNoti} onClose={() => setDetailNoti(null)} />
      )}
    </div>
  );
}
