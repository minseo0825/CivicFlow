import { useState } from 'react';
import { describeError } from '../../utils/staffApi';
import Avatar from './Avatar';

const TARGETS = [
  { val: 'self', label: '내 일정' },
  { val: 'individual', label: '개별 담당자' },
  { val: 'multiple', label: '복수 담당자' },
  { val: 'all', label: '부서 전체' },
];

const complaintCode = (id) => `CF-2026-${String(id).padStart(4, '0')}`;

// 부서 관리자의 일정 추가·수정 모달: 내 일정 또는 소속 부서 담당자에게 일정 배정
export default function AdminScheduleModal({ mode, initial, officers, complaints, onSave, onDelete, onClose }) {
  // 수정 시 내 일정은 배정 대상을 바꿀 수 없고, 배정된 일정은 '내 일정'으로 바꿀 수 없다
  const isEdit = mode === 'edit';
  const ownEdit = isEdit && initial.target === 'self';
  const assignedEdit = isEdit && initial.target !== 'self';

  const [form, setForm] = useState(initial);
  const [officerSearch, setOfficerSearch] = useState('');
  const [complaintSearch, setComplaintSearch] = useState(initial.complaint_id ? `${complaintCode(initial.complaint_id)} ${initial.complaint_title || ''}`.trim() : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const needsOfficers = form.target === 'individual' || form.target === 'multiple';

  const keyword = officerSearch.trim().toLowerCase();
  const visibleOfficers = officers.filter((o) =>
    !keyword || o.username?.toLowerCase().includes(keyword) || o.email?.toLowerCase().includes(keyword)
  );

  const ckw = complaintSearch.trim().toLowerCase();
  const ckwNum = ckw.replace(/^cf-\d{4}-0*/, '');
  const complaintResults = form.complaint_id ? [] : complaints.filter((c) =>
    c.title?.toLowerCase().includes(ckw) || complaintCode(c.id).toLowerCase().includes(ckw) || (ckwNum !== '' && String(c.id) === ckwNum)
  ).slice(0, 8);

  const toggleOfficer = (id) => {
    if (form.target === 'individual') return set({ assignee_ids: [id] });
    set({ assignee_ids: form.assignee_ids.includes(id) ? form.assignee_ids.filter((x) => x !== id) : [...form.assignee_ids, id] });
  };

  const changeTarget = (target) => set({ target, assignee_ids: target === 'individual' ? form.assignee_ids.slice(0, 1) : form.assignee_ids });

  const handleSave = async () => {
    if (!form.title.trim()) return setError('일정 제목을 입력해주세요.');
    if (!form.schedule_date) return setError('일정 날짜를 선택해주세요.');
    if (needsOfficers && form.assignee_ids.length === 0) return setError('일정을 배정할 담당자를 선택해주세요.');
    if (form.target === 'all' && officers.length === 0) return setError('소속 부서에 등록된 담당자가 없습니다.');
    setSaving(true);
    setError('');
    try {
      await onSave({
        title: form.title,
        schedule_date: form.schedule_date,
        schedule_type: form.schedule_type,
        memo: form.memo,
        complaint_id: form.complaint_id || null,
        target: form.target,
        assignee_ids: form.target === 'all' || form.target === 'self' ? [] : form.assignee_ids,
        notify: form.target === 'self' ? false : form.notify,
      });
    } catch (e) {
      setError(`일정을 저장하지 못했습니다. ${describeError(e)}`);
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    setError('');
    try {
      await onDelete();
    } catch (e) {
      setError(`일정을 삭제하지 못했습니다. ${describeError(e)}`);
      setSaving(false);
    }
  };

  const targetCount = form.target === 'all' ? officers.length : form.assignee_ids.length;

  return (
    <div className="dash-modal-overlay" onClick={onClose}>
      <div className="dash-modal" style={{ width: 520, maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div className="dash-modal-title">{isEdit ? '일정 수정' : '일정 추가'}</div>

        <div className="sf-fg">
          <label>일정 제목 <span className="req">*</span></label>
          <input type="text" value={form.title} maxLength={255} onChange={(e) => set({ title: e.target.value })} placeholder="일정 제목을 입력하세요" />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="sf-fg">
            <label>일정 날짜 <span className="req">*</span></label>
            <input type="date" value={form.schedule_date} onChange={(e) => set({ schedule_date: e.target.value })} />
          </div>
          <div className="sf-fg">
            <label>일정 유형</label>
            <select value={form.schedule_type} onChange={(e) => set({ schedule_type: e.target.value })}>
              <option value="task">처리 예정</option>
              <option value="deadline">마감 예정</option>
              <option value="assigned">신규 배정</option>
              <option value="memo">메모</option>
            </select>
          </div>
        </div>

        {!ownEdit && (
          <div className="sf-fg">
            <label>배정 대상 <span className="req">*</span></label>
            <div style={{ display: 'flex', gap: 8 }}>
              {TARGETS.filter((t) => !(assignedEdit && t.val === 'self')).map((t) => (
                <button key={t.val} type="button" onClick={() => changeTarget(t.val)}
                  style={{
                    padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: 700, border: '1px solid', cursor: 'pointer', fontFamily: 'inherit',
                    background: form.target === t.val ? '#172238' : '#fff', color: form.target === t.val ? '#fff' : '#374151',
                    borderColor: form.target === t.val ? '#172238' : '#d1d5db',
                  }}>{t.label}</button>
              ))}
            </div>
          </div>
        )}

        {needsOfficers && (
          <div className="sf-fg">
            <label>민원 담당자 선택 <span className="req">*</span></label>
            <input type="text" value={officerSearch} onChange={(e) => setOfficerSearch(e.target.value)} placeholder="이름 또는 아이디(이메일)로 검색" />
            <div role="listbox" aria-multiselectable={form.target === 'multiple'} style={{ maxHeight: 208, overflowY: 'auto', border: '1px solid #e2e6ec', borderRadius: 6, marginTop: 4, background: '#fff' }}>
              {officers.length === 0 ? (
                <div style={{ padding: 14, fontSize: 12, color: '#9ca3af', textAlign: 'center' }}>소속 부서 담당자가 없습니다.</div>
              ) : visibleOfficers.length === 0 ? (
                <div style={{ padding: 14, fontSize: 12, color: '#9ca3af', textAlign: 'center' }}>검색 결과가 없습니다.</div>
              ) : visibleOfficers.map((o) => {
                const checked = form.assignee_ids.includes(o.id);
                return (
                  <div
                    key={o.id}
                    role="option"
                    aria-selected={checked}
                    tabIndex={0}
                    onClick={() => toggleOfficer(o.id)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleOfficer(o.id); } }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10, height: 52, padding: '0 12px', boxSizing: 'border-box',
                      borderBottom: '1px solid #f0f2f5', cursor: 'pointer', background: checked ? '#eef4fc' : '#fff', transition: 'background .12s',
                    }}
                  >
                    <input
                      type={form.target === 'individual' ? 'radio' : 'checkbox'}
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
                    <span style={{ flex: 'none', fontSize: 11, color: '#6b7a8d', whiteSpace: 'nowrap' }}>민원 담당자</span>
                  </div>
                );
              })}
            </div>
            <div style={{ fontSize: 11, color: '#778090', marginTop: 4 }}>선택된 담당자 {form.assignee_ids.length}명</div>
          </div>
        )}
        {form.target === 'all' && (
          <div style={{ fontSize: 12, color: '#1555a4', marginBottom: 12, padding: '6px 10px', background: '#e8f0fb', borderRadius: 6 }}>
            소속 부서 담당자 {officers.length}명 전체에게 일정이 배정됩니다.
          </div>
        )}

        <div className="sf-fg">
          <label>관련 민원 (선택)</label>
          <input
            type="text"
            value={complaintSearch}
            onChange={(e) => { setComplaintSearch(e.target.value); set({ complaint_id: '', complaint_title: '' }); }}
            placeholder="민원 번호 또는 제목으로 검색"
          />
          {complaintSearch && !form.complaint_id && (
            <div style={{ border: '1px solid #e2e6ec', borderRadius: 6, maxHeight: 120, overflowY: 'auto', marginTop: 4 }}>
              {complaintResults.length === 0 ? (
                <div style={{ padding: '8px 12px', fontSize: 12, color: '#9ca3af' }}>검색 결과 없음</div>
              ) : complaintResults.map((c) => (
                <div key={c.id}
                  onClick={() => { set({ complaint_id: c.id, complaint_title: c.title }); setComplaintSearch(`${complaintCode(c.id)} ${c.title}`); }}
                  style={{ padding: '8px 12px', fontSize: 12, cursor: 'pointer', borderBottom: '1px solid #f0f2f5' }}>
                  {complaintCode(c.id)} — {c.title}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="sf-fg">
          <label>상세 내용</label>
          <textarea value={form.memo} rows={3} onChange={(e) => set({ memo: e.target.value })} placeholder="상세 내용을 입력하세요" />
        </div>

        {form.target !== 'self' && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#374151', cursor: 'pointer', marginBottom: 6 }}>
            <input type="checkbox" checked={form.notify} onChange={(e) => set({ notify: e.target.checked })} style={{ accentColor: '#172238' }} />
            담당자에게 알림 발송 {targetCount > 0 && <span style={{ color: '#778090', fontSize: 12 }}>({targetCount}명에게 각 1건)</span>}
          </label>
        )}

        {error && <div style={{ fontSize: 12, color: '#e23b45', marginBottom: 8 }}>{error}</div>}

        <div className="dash-modal-footer">
          {isEdit && <button type="button" className="sf-btn-del" onClick={handleDelete} disabled={saving}>삭제</button>}
          <button type="button" className="sf-btn-cancel" onClick={onClose} disabled={saving}>취소</button>
          <button type="button" className="sf-btn-ok" onClick={handleSave} disabled={saving}>{saving ? '저장 중...' : '저장'}</button>
        </div>
      </div>
    </div>
  );
}
