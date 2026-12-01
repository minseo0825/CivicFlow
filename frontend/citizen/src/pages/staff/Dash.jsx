import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useComplaints } from '../../contexts/ComplaintContext';
import { API_BASE_URL as BASE_URL } from '../../config/api';
import ScheduleCalendar from '../../components/staff/ScheduleCalendar';
import WorkChecklist from '../../components/staff/WorkChecklist';

const getToken = () => sessionStorage.getItem('civicflow_token');

// ── 유틸 ──────────────────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, '0');
const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toYMD = (dateStr) => {
  if (!dateStr) return '';
  return dateStr.split('T')[0];
};
const fmtComplaintCode = (id) => `CF-2026-${String(id).padStart(4, '0')}`;
const relTime = (isoStr) => {
  const diff = Date.now() - new Date(isoStr).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return '방금 전';
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
};

const STATUS_MAP = {
  SUBMITTED:  { label: '접수 대기',  short: '접수대기',  cls: 'wait',  color: '#e23b45' },
  ASSIGNED:   { label: '접수 대기',  short: '배정완료',  cls: 'wait',  color: '#e23b45' },
  PROCESSING: { label: '처리 중',    short: '처리중',    cls: 'proc',  color: '#f59e0b' },
  COMPLETED:  { label: '처리 완료',  short: '처리완료',  cls: 'done',  color: '#22c55e' },
  REJECTED:   { label: '반려',       short: '반려',      cls: 'done',  color: '#9ca3af' },
};

const WORK_STATUS_MAP = {
  unread:      { label: '미확인',    color: '#e23b45' },
  read:        { label: '확인 완료', color: '#1555a4' },
  in_progress: { label: '업무 진행', color: '#f59e0b' },
  completed:   { label: '업무 완료', color: '#22c55e' },
};

// 업무 상태 다음 단계 (담당자가 누르는 버튼)
const WORK_NEXT_ACTION = {
  read:        { next: 'in_progress', label: '업무 시작' },
  in_progress: { next: 'completed',   label: '업무 완료 처리' },
};

const WORK_PRIORITY_LABEL = { normal: '일반', important: '중요', urgent: '긴급' };

// ── 도넛 차트 SVG ─────────────────────────────────────────────────
// ── 일정 모달 ────────────────────────────────────────────────────
function ScheduleModal({ mode, form, setForm, onSave, onClose, onDelete, loading, error }) {
  return (
    <div className="dash-modal-overlay" onClick={onClose}>
      <div className="dash-modal" onClick={(e) => e.stopPropagation()}>
        <div className="dash-modal-title">{mode === 'add' ? '일정 추가' : '일정 수정'}</div>
        <div className="sf-fg">
          <label>제목 <span className="req">*</span></label>
          <input
            type="text"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="일정 제목을 입력하세요"
          />
        </div>
        <div className="sf-fg">
          <label>날짜 <span className="req">*</span></label>
          <input
            type="date"
            value={form.schedule_date}
            onChange={(e) => setForm((f) => ({ ...f, schedule_date: e.target.value }))}
          />
        </div>
        <div className="sf-fg">
          <label>유형</label>
          <select value={form.schedule_type} onChange={(e) => setForm((f) => ({ ...f, schedule_type: e.target.value }))}>
            <option value="task">처리 예정</option>
            <option value="deadline">마감 예정</option>
            <option value="assigned">신규 배정</option>
            <option value="memo">메모</option>
          </select>
        </div>
        <div className="sf-fg">
          <label>메모</label>
          <textarea
            value={form.memo}
            onChange={(e) => setForm((f) => ({ ...f, memo: e.target.value }))}
            placeholder="추가 메모를 입력하세요"
            rows={3}
          />
        </div>
        {error && <div style={{ fontSize: 12, color: '#e23b45', marginBottom: 8 }}>{error}</div>}
        <div className="dash-modal-footer">
          {mode === 'edit' && (
            <button className="sf-btn-del" onClick={onDelete} disabled={loading}>삭제</button>
          )}
          <button className="sf-btn-cancel" onClick={onClose} disabled={loading}>취소</button>
          <button className="sf-btn-ok" onClick={onSave} disabled={loading}>
            {loading ? '저장 중...' : '저장'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── 메인 대시보드 컴포넌트 ────────────────────────────────────────
export default function Dash({ setPage, goToDetail }) {
  const { user } = useAuth();
  const { complaints, fetchComplaints } = useComplaints();

  const today = new Date();
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth() + 1);
  const [selectedDate, setSelectedDate] = useState(fmtDate(today));

  const [schedules, setSchedules] = useState([]);
  const [schedLoading, setSchedLoading] = useState(false);
  const [schedError, setSchedError] = useState('');
  const [scheduleError, setScheduleError] = useState('');
  const [notiError, setNotiError] = useState('');

  const [modalMode, setModalMode] = useState(null); // null | 'add' | 'edit'
  const [modalForm, setModalForm] = useState({ title: '', schedule_date: '', schedule_type: 'task', memo: '' });
  const [editingId, setEditingId] = useState(null);
  const [savingSchedule, setSavingSchedule] = useState(false);

  const [notifications, setNotifications] = useState([]);
  const [notiLoading, setNotiLoading] = useState(false);

  const [workNotis, setWorkNotis] = useState(null);
  const [workNotiError, setWorkNotiError] = useState('');
  const [workDetail, setWorkDetail] = useState(null);
  const [workUpdating, setWorkUpdating] = useState(false);

  // 로그인 직후에도 내 민원이 보이도록 화면이 열릴 때 민원 목록을 다시 불러온다
  useEffect(() => { fetchComplaints(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 담당자 본인 민원 필터 ───────────────────────────────────────
  const myComplaints = complaints.filter((c) => c.assigned_to === user?.id);

  // 전체 민원·접수 대기는 모든 담당자가 같은 숫자를 보고(먼저 처리한 사람이 가져가면 모두에게서 빠짐),
  // 처리 완료·처리 중은 내가 맡은 민원만 센다
  const stats = {
    total:      complaints.length,
    completed:  myComplaints.filter((c) => c.status === 'COMPLETED').length,
    processing: myComplaints.filter((c) => c.status === 'PROCESSING').length,
    waiting:    complaints.filter((c) => ['SUBMITTED', 'ASSIGNED'].includes(c.status)).length,
  };

  // ── 일정 불러오기 ───────────────────────────────────────────────
  const fetchSchedules = useCallback(async () => {
    setSchedLoading(true);
    setSchedError('');
    try {
      const res = await fetch(
        `${BASE_URL}/schedules?year=${calYear}&month=${calMonth}`,
        { headers: { Authorization: `Bearer ${getToken()}` } }
      );
      if (!res.ok) throw new Error(`일정 조회 실패 (${res.status})`);
      setSchedules(await res.json());
    } catch (e) {
      console.error('일정 조회 실패:', e);
      setSchedError(e instanceof TypeError ? '서버에 연결할 수 없습니다.' : e.message);
    } finally {
      setSchedLoading(false);
    }
  }, [calYear, calMonth]);

  useEffect(() => { fetchSchedules(); }, [fetchSchedules]);

  // ── 알림 불러오기 ───────────────────────────────────────────────
  const fetchNotifications = useCallback(async () => {
    setNotiLoading(true);
    setNotiError('');
    try {
      const res = await fetch(`${BASE_URL}/notifications`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error(`알림 조회 실패 (${res.status})`);
      setNotifications(await res.json());
    } catch (e) {
      console.error('알림 조회 실패:', e);
      setNotiError(e instanceof TypeError ? '서버에 연결할 수 없습니다.' : e.message);
    } finally {
      setNotiLoading(false);
    }
  }, []);

  useEffect(() => { fetchNotifications(); }, [fetchNotifications]);

  // ── 부서 관리자가 보낸 업무 알림(받은 알림) 불러오기 ─────────────
  const fetchWorkNotis = useCallback(async () => {
    try {
      const res = await fetch(`${BASE_URL}/work-notifications/received`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error(res.status === 404 ? '서버에 업무 알림 API가 없습니다 (404).' : `요청 실패 (${res.status})`);
      setWorkNotis(await res.json());
      setWorkNotiError('');
    } catch (e) {
      setWorkNotiError(e instanceof TypeError ? '서버에 연결할 수 없습니다.' : e.message);
    }
  }, []);

  useEffect(() => { fetchWorkNotis(); }, [fetchWorkNotis]);

  // ── 업무 상태 변경 (확인 → 진행 → 완료) ─────────────────────────
  const changeWorkStatus = async (noti, status) => {
    setWorkUpdating(true);
    try {
      const res = await fetch(`${BASE_URL}/work-notifications/${noti.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error(`상태 변경 실패 (${res.status})`);
      await fetchWorkNotis();
      setWorkDetail((d) => (d && d.id === noti.id ? { ...d, status } : d));
    } catch (e) {
      alert(`업무 상태를 변경하지 못했습니다. ${e.message}`);
    } finally {
      setWorkUpdating(false);
    }
  };

  // ── 업무 알림 열기 (미확인이면 자동으로 확인 완료 처리) ──────────
  const openWorkNoti = async (noti) => {
    setWorkDetail(noti);
    if (noti.status === 'unread') await changeWorkStatus(noti, 'read');
  };

  // ── 일정 추가 모달 열기 ────────────────────────────────────────
  const openAddModal = () => {
    setModalForm({ title: '', schedule_date: selectedDate, schedule_type: 'task', memo: '' });
    setEditingId(null);
    setScheduleError('');
    setModalMode('add');
  };

  // ── 일정 수정 모달 열기 ────────────────────────────────────────
  const openEditModal = (s) => {
    setModalForm({
      title: s.title,
      schedule_date: s.schedule_date?.split('T')[0] || s.schedule_date,
      schedule_type: s.schedule_type,
      memo: s.memo || '',
    });
    setEditingId(s.id);
    setScheduleError('');
    setModalMode('edit');
  };

  // ── 일정 저장 ──────────────────────────────────────────────────
  const handleSaveSchedule = async () => {
    if (!modalForm.title.trim() || !modalForm.schedule_date) return;
    setSavingSchedule(true);
    setScheduleError('');
    try {
      const isEdit = modalMode === 'edit' && editingId;
      const url = isEdit ? `${BASE_URL}/schedules/${editingId}` : `${BASE_URL}/schedules`;
      const method = isEdit ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify(modalForm),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message ? `${body.message} (${res.status})` : `일정 저장 실패 (${res.status})`);
      }
      await fetchSchedules();
      setModalMode(null);
    } catch (e) {
      console.error('일정 저장 실패:', e);
      setScheduleError(e instanceof TypeError ? '서버에 연결할 수 없습니다.' : e.message);
    } finally {
      setSavingSchedule(false);
    }
  };

  // ── 목록에서 바로 삭제 ─────────────────────────────────────────
  const handleDeleteScheduleItem = async (s) => {
    if (!window.confirm(`'${s.title}' 일정을 삭제할까요?`)) return;
    try {
      const res = await fetch(`${BASE_URL}/schedules/${s.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error(`일정 삭제 실패 (${res.status})`);
      await fetchSchedules();
    } catch (e) {
      console.error('일정 삭제 실패:', e);
      alert(e instanceof TypeError ? '서버에 연결할 수 없습니다.' : e.message);
    }
  };

  // ── 일정 삭제 ──────────────────────────────────────────────────
  const handleDeleteSchedule = async () => {
    if (!editingId) return;
    setSavingSchedule(true);
    setScheduleError('');
    try {
      const res = await fetch(`${BASE_URL}/schedules/${editingId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error(`일정 삭제 실패 (${res.status})`);
      await fetchSchedules();
      setModalMode(null);
    } catch (e) {
      console.error('일정 삭제 실패:', e);
      setScheduleError(e instanceof TypeError ? '서버에 연결할 수 없습니다.' : e.message);
    } finally {
      setSavingSchedule(false);
    }
  };

  // ── 알림 읽음 처리 ─────────────────────────────────────────────
  const handleReadNoti = async (noti) => {
    if (!noti.is_read) {
      try {
        await fetch(`${BASE_URL}/notifications/${noti.id}/read`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        setNotifications((prev) =>
          prev.map((n) => (n.id === noti.id ? { ...n, is_read: 1 } : n))
        );
      } catch (e) {
        console.error('읽음 처리 실패:', e);
      }
    }
    // 알림 클릭 시 해당 화면으로 이동
    if (noti.complaint_id) {
      if (noti.noti_type === 'deadline') {
        goToDetail ? goToDetail(noti.complaint_id) : setPage('detail');
      } else {
        goToDetail ? goToDetail(noti.complaint_id) : setPage('list');
      }
    } else if (noti.noti_type === 'notice') {
      setPage('notice');
    } else if (noti.noti_type === 'chat_invite') {
      setPage('chat');
    }
  };

  // ── 전체 읽음 처리 ─────────────────────────────────────────────
  const handleReadAll = async () => {
    try {
      await fetch(`${BASE_URL}/notifications/read-all`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    } catch (e) {
      console.error('전체 읽음 처리 실패:', e);
    }
  };

  // 업무 알림 조회에 성공하면 notifications 테이블의 work_order 중복 항목은 숨긴다
  const generalNotis = workNotis ? notifications.filter((n) => n.noti_type !== 'work_order') : notifications;
  const unreadCount = generalNotis.filter((n) => !n.is_read).length + (workNotis || []).filter((w) => w.status === 'unread').length;
  const recentComplaints = [...complaints].slice(0, 5);

  // ── 렌더 ──────────────────────────────────────────────────────
  return (
    <div className="staff-dash-wrap">
      {/* ① 페이지 타이틀 */}
      <div className="dash-page-header">
        <div>
          <div className="s-dash-title">대시보드</div>
          <div className="s-dash-desc">배정된 민원과 처리 현황을 한눈에 확인하세요.</div>
        </div>
        <div className="dash-today-label">
          {today.getFullYear()}년 {pad(today.getMonth() + 1)}월 {pad(today.getDate())}일 ({['일','월','화','수','목','금','토'][today.getDay()]})
        </div>
      </div>

      {/* ① 상단 요약 카드 */}
      <div className="s-stat-row">
        {[
          { label: '전체 민원',  val: stats.total,      cls: 'c1', filter: null },
          { label: '처리 완료',  val: stats.completed,  cls: 'c2', filter: 'COMPLETED' },
          { label: '처리 중',    val: stats.processing, cls: 'c3', filter: 'PROCESSING' },
          { label: '접수 대기',  val: stats.waiting,    cls: 'c4', filter: 'waiting' },
        ].map((card) => (
          <div
            key={card.label}
            className={`s-stat ${card.cls} stat-clickable`}
            onClick={() => setPage('list')}
            title="내 민원 조회로 이동"
          >
            <div className="st-label">{card.label}</div>
            <div>
              <span className="st-val">{card.val}</span>
              <span className="st-unit">건</span>
            </div>
          </div>
        ))}
      </div>

      {/* ② 중단: 캘린더 + 처리 현황 */}
      <div className="dash-mid-row">
        {/* ② 민원 처리 일정 */}
        <div className="s-card dash-cal-card">
          <ScheduleCalendar
            title="민원 처리 일정"
            schedules={schedules}
            loading={schedLoading}
            error={schedError}
            onRetry={fetchSchedules}
            year={calYear}
            month={calMonth}
            onPrev={() => { if (calMonth === 1) { setCalYear((y) => y - 1); setCalMonth(12); } else setCalMonth((m) => m - 1); }}
            onNext={() => { if (calMonth === 12) { setCalYear((y) => y + 1); setCalMonth(1); } else setCalMonth((m) => m + 1); }}
            onToday={() => { const t = new Date(); setCalYear(t.getFullYear()); setCalMonth(t.getMonth() + 1); setSelectedDate(fmtDate(t)); }}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            onAdd={openAddModal}
            onEdit={openEditModal}
            onDelete={handleDeleteScheduleItem}
            canEdit={(item) => !item.assigned_by}
          />
        </div>

        <WorkChecklist date={selectedDate} />
      </div>

      {/* ④⑤ 하단: 최근 민원 + 업무 알림 */}
      <div className="dash-bot-row">
        {/* ④ 최근 민원 현황 */}
        <div className="s-card">
          <div className="s-card-title">
            <span>최근 민원 현황</span>
            <a onClick={() => setPage('list')} style={{ cursor: 'pointer' }}>전체보기 ›</a>
          </div>
          <table className="s-mini-tbl dash-complaint-tbl">
            <thead>
              <tr>
                <th>민원번호</th>
                <th>민원 제목</th>
                <th>분류 유형</th>
                <th>접수일</th>
                <th>상태</th>
              </tr>
            </thead>
            <tbody>
              {recentComplaints.length === 0 ? (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', padding: '24px', color: '#9ca3af' }}>
                    등록된 민원이 없습니다.
                  </td>
                </tr>
              ) : (
                recentComplaints.map((c) => {
                  const st = STATUS_MAP[c.status] || { label: c.status, cls: '', color: '#9ca3af' };
                  return (
                    <tr
                      key={c.id}
                      style={{ cursor: 'pointer' }}
                      onClick={() => goToDetail ? goToDetail(c.id) : setPage('list')}
                    >
                      <td className="tnum">{fmtComplaintCode(c.id)}</td>
                      <td className="complaint-title-cell">
                        {c.title?.length > 18 ? c.title.slice(0, 18) + '…' : c.title}
                      </td>
                      <td>
                        <span className="s-cat-badge" style={{ fontSize: 11 }}>
                          {c.ai_category || c.category_name || '미분류'}
                        </span>
                      </td>
                      <td style={{ color: '#9ca3af', fontSize: 11 }}>{toYMD(c.created_at)}</td>
                      <td>
                        <span
                          className={`sbadge ${st.cls}`}
                          style={{ fontSize: 11, whiteSpace: 'nowrap' }}
                        >
                          {st.short}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ⑤ 업무 알림 */}
        <div className="s-card">
          <div className="s-card-title">
            <span>
              업무 알림
              {unreadCount > 0 && (
                <span className="noti-badge-count">{unreadCount}</span>
              )}
            </span>
            {unreadCount > 0 && (
              <a onClick={handleReadAll} style={{ cursor: 'pointer' }}>전체 읽음</a>
            )}
          </div>

          {notiLoading ? (
            <div style={{ padding: '20px', textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>
              불러오는 중...
            </div>
          ) : generalNotis.length === 0 && (workNotis || []).length === 0 ? (
            <div style={{ padding: '24px 0', textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>
              {workNotiError || notiError ? '' : '새로운 알림이 없습니다.'}
              {(workNotiError || notiError) && (
                <span style={{ color: '#e23b45' }}>알림을 불러오지 못했습니다. {workNotiError || notiError}</span>
              )}
            </div>
          ) : (
            <div className="noti-list">
              {workNotiError && (
                <div style={{ padding: '6px 12px', fontSize: 11, color: '#e23b45' }}>
                  업무 알림을 불러오지 못했습니다. {workNotiError}
                </div>
              )}
              {(workNotis || []).slice(0, 4).map((w) => {
                const st = WORK_STATUS_MAP[w.status] || WORK_STATUS_MAP.unread;
                return (
                  <div
                    key={`work-${w.id}`}
                    className={`noti-item${w.status === 'unread' ? ' unread' : ''}`}
                    onClick={() => openWorkNoti(w)}
                  >
                    <div className="noti-body">
                      <div className="noti-title">[{WORK_PRIORITY_LABEL[w.priority] || '일반'}] {w.title}</div>
                      <div className="noti-desc">
                        {w.sender_name ? `${w.sender_name} · ` : ''}
                        {w.due_date ? `기한 ${toYMD(w.due_date)}` : '기한 없음'}
                      </div>
                      <div className="noti-time">{relTime(w.created_at)}</div>
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 700, color: st.color, whiteSpace: 'nowrap' }}>{st.label}</span>
                  </div>
                );
              })}
              {generalNotis.slice(0, 6).map((n) => (
                <div
                  key={n.id}
                  className={`noti-item${n.is_read ? '' : ' unread'}`}
                  onClick={() => handleReadNoti(n)}
                >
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

      {/* 업무 알림 상세 모달 */}
      {workDetail && (
        <div className="dash-modal-overlay" onClick={() => setWorkDetail(null)}>
          <div className="dash-modal" onClick={(e) => e.stopPropagation()}>
            <div className="dash-modal-title">{workDetail.title}</div>
            <div style={{ fontSize: 13, color: '#374151', lineHeight: 1.8, background: '#f7f8fa', borderRadius: 8, padding: '12px 14px', marginBottom: 12 }}>
              {workDetail.content}
            </div>
            <div style={{ fontSize: 12, color: '#778090', marginBottom: 12, lineHeight: 1.8 }}>
              {workDetail.sender_name && <div>발신: <strong style={{ color: '#172238' }}>{workDetail.sender_name}</strong></div>}
              {workDetail.due_date && <div>처리 기한: <strong style={{ color: '#172238' }}>{toYMD(workDetail.due_date)}</strong></div>}
              {workDetail.complaint_title && <div>관련 민원: <strong style={{ color: '#1555a4' }}>{workDetail.complaint_title}</strong></div>}
              <div>
                현재 상태:{' '}
                <strong style={{ color: (WORK_STATUS_MAP[workDetail.status] || WORK_STATUS_MAP.unread).color }}>
                  {(WORK_STATUS_MAP[workDetail.status] || WORK_STATUS_MAP.unread).label}
                </strong>
              </div>
            </div>
            <div className="dash-modal-footer">
              <button className="sf-btn-cancel" onClick={() => setWorkDetail(null)} disabled={workUpdating}>닫기</button>
              {WORK_NEXT_ACTION[workDetail.status] && (
                <button
                  className="sf-btn-ok"
                  onClick={() => changeWorkStatus(workDetail, WORK_NEXT_ACTION[workDetail.status].next)}
                  disabled={workUpdating}
                >
                  {workUpdating ? '처리 중...' : WORK_NEXT_ACTION[workDetail.status].label}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 일정 모달 */}
      {modalMode && (
        <ScheduleModal
          mode={modalMode}
          form={modalForm}
          setForm={setModalForm}
          onSave={handleSaveSchedule}
          onClose={() => setModalMode(null)}
          onDelete={handleDeleteSchedule}
          loading={savingSchedule}
          error={scheduleError}
        />
      )}
    </div>
  );
}
