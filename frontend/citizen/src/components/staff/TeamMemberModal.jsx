import { useState, useEffect } from 'react';
import { apiFetch, describeError, WORK_STATUS_META, formatDateLabel } from '../../utils/staffApi';
import Avatar from './Avatar';

const SCHEDULE_TYPE_LABEL = { deadline: '마감 예정', task: '처리 예정', assigned: '신규 배정', memo: '메모' };
const STATUS_OPTIONS = ['working', 'trip', 'leave'];

// 부서원 프로필·선택 날짜 근무 상태·업무 일정 확인 및 근무 상태 등록·수정 (부서 관리자 전용)
export default function TeamMemberModal({ member, date, deptName, onClose, onChanged }) {
  const [form, setForm] = useState({ status: member.status || 'working', start: date, end: date, memo: member.memo || '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [schedules, setSchedules] = useState({ loading: true, error: '', rows: [] });

  const [year, month] = date.split('-');

  useEffect(() => {
    let cancelled = false;
    setSchedules({ loading: true, error: '', rows: [] });
    apiFetch(`/schedules?officer_id=${member.id}&year=${Number(year)}&month=${Number(month)}`)
      .then((rows) => { if (!cancelled) setSchedules({ loading: false, error: '', rows }); })
      .catch((e) => { if (!cancelled) setSchedules({ loading: false, error: describeError(e), rows: [] }); });
    return () => { cancelled = true; };
  }, [member.id, year, month]);

  const current = WORK_STATUS_META[member.status || 'none'];

  const handleSave = async () => {
    if (!form.start || !form.end) return setError('시작일과 종료일을 입력해주세요.');
    if (form.end < form.start) return setError('종료일은 시작일 이후여야 합니다.');
    setSaving(true); setError(''); setNotice('');
    try {
      await apiFetch('/work-status', {
        method: 'PUT',
        body: JSON.stringify({ user_ids: [member.id], start_date: form.start, end_date: form.end, status: form.status, memo: form.memo }),
      });
      setNotice('근무 상태가 저장되었습니다.');
      await onChanged();
    } catch (e) {
      setError(`저장하지 못했습니다. ${describeError(e)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (!form.start || !form.end) return setError('시작일과 종료일을 입력해주세요.');
    if (!window.confirm(`${form.start} ~ ${form.end} 근무 상태를 삭제하고 '미등록'으로 되돌릴까요?`)) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await apiFetch(`/work-status?user_ids=${member.id}&start_date=${form.start}&end_date=${form.end}`, { method: 'DELETE' });
      setNotice('선택한 기간이 미등록으로 변경되었습니다.');
      await onChanged();
    } catch (e) {
      setError(`삭제하지 못했습니다. ${describeError(e)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="dash-modal-overlay" onClick={onClose}>
      <div className="dash-modal" style={{ width: 520, maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
          <Avatar name={member.username} src={member.profile_image_url} size={56} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#172238' }}>{member.username}</div>
            <div style={{ fontSize: 12, color: '#778090', marginTop: 2 }}>민원 담당자{deptName ? ` · ${deptName}` : ''}</div>
            <div style={{ fontSize: 12, color: '#778090', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{member.email}</div>
          </div>
          <span style={{ marginLeft: 'auto', flexShrink: 0, padding: '3px 10px', borderRadius: 10, fontSize: 11, fontWeight: 700, color: current.color, background: current.bg }}>
            {formatDateLabel(date)} · {current.label}
          </span>
        </div>

        <div style={{ fontSize: 13, fontWeight: 800, color: '#172238', marginBottom: 8 }}>근무 상태 등록·수정</div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          {STATUS_OPTIONS.map((key) => {
            const meta = WORK_STATUS_META[key];
            const on = form.status === key;
            return (
              <button key={key} type="button" onClick={() => setForm((f) => ({ ...f, status: key }))}
                style={{ flex: 1, padding: '7px 0', borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                  border: `1px solid ${on ? meta.color : '#d1d5db'}`, background: on ? meta.bg : '#fff', color: on ? meta.color : '#374151' }}>
                {meta.label}
              </button>
            );
          })}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="sf-fg">
            <label>시작일</label>
            <input type="date" value={form.start} onChange={(e) => setForm((f) => ({ ...f, start: e.target.value, end: f.end < e.target.value ? e.target.value : f.end }))} />
          </div>
          <div className="sf-fg">
            <label>종료일 (하루면 같은 날짜)</label>
            <input type="date" value={form.end} min={form.start} onChange={(e) => setForm((f) => ({ ...f, end: e.target.value }))} />
          </div>
        </div>
        <div className="sf-fg">
          <label>메모 (선택)</label>
          <input type="text" value={form.memo} maxLength={255} onChange={(e) => setForm((f) => ({ ...f, memo: e.target.value }))} placeholder="예: 외부 교육, 현장 점검" />
        </div>
        {error && <div style={{ fontSize: 12, color: '#e23b45', marginBottom: 8 }}>{error}</div>}
        {notice && <div style={{ fontSize: 12, color: '#15803d', marginBottom: 8 }}>{notice}</div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginBottom: 16 }}>
          <button type="button" className="sf-btn-del" onClick={handleClear} disabled={saving}>미등록으로 되돌리기</button>
          <button type="button" className="sf-btn-ok" onClick={handleSave} disabled={saving}>{saving ? '저장 중...' : '근무 상태 저장'}</button>
        </div>

        <div style={{ fontSize: 13, fontWeight: 800, color: '#172238', marginBottom: 8 }}>{Number(month)}월 업무 일정</div>
        <div style={{ maxHeight: 170, overflowY: 'auto', border: '1px solid #e2e6ec', borderRadius: 8 }}>
          {schedules.loading ? (
            <div style={{ padding: 16, textAlign: 'center', fontSize: 12, color: '#9aa3b0' }}>불러오는 중...</div>
          ) : schedules.error ? (
            <div style={{ padding: 16, textAlign: 'center', fontSize: 12, color: '#e23b45' }}>일정을 불러오지 못했습니다. {schedules.error}</div>
          ) : schedules.rows.length === 0 ? (
            <div style={{ padding: 16, textAlign: 'center', fontSize: 12, color: '#9aa3b0' }}>등록된 일정이 없습니다.</div>
          ) : schedules.rows.map((s) => {
            const d = (s.schedule_date || '').split('T')[0];
            return (
              <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderBottom: '1px solid #f0f2f5', background: d === date ? '#eef4fc' : '#fff' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#1555a4', whiteSpace: 'nowrap' }}>{d.slice(5).replace('-', '.')}</span>
                <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 600, color: '#172238', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={s.title}>{s.title}</span>
                {s.assigned_by && <span style={{ fontSize: 10, fontWeight: 700, color: '#172238', border: '1px solid #172238', borderRadius: 4, padding: '1px 5px', whiteSpace: 'nowrap' }}>배정</span>}
                <span style={{ fontSize: 11, color: '#6b7a8d', whiteSpace: 'nowrap' }}>{SCHEDULE_TYPE_LABEL[s.schedule_type] || '메모'}</span>
              </div>
            );
          })}
        </div>

        <div className="dash-modal-footer">
          <button type="button" className="sf-btn-cancel" onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  );
}
