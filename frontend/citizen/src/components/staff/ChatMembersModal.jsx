import { useState } from 'react';
import StaffModal from './StaffModal';
import Avatar from './Avatar';
import { ROLE_LABEL } from './PeoplePicker';
import { apiFetch, describeError } from '../../utils/staffApi';

// 채팅방 참여자 목록 + 그룹 채팅방 이름 변경 + 채팅방 나가기
export default function ChatMembersModal({ room, title, meId, onClose, onRenamed, onLeft }) {
  const [name, setName] = useState(room.name || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const canRename = !room.is_dm;

  const rename = async () => {
    if (!name.trim()) return setError('채팅방 이름을 입력해주세요.');
    setBusy(true); setError(''); setNotice('');
    try {
      await apiFetch(`/chat/rooms/${room.id}`, { method: 'PATCH', body: JSON.stringify({ name: name.trim() }) });
      setNotice('채팅방 이름이 변경되었습니다.');
      await onRenamed();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (!window.confirm('이 채팅방에서 나갈까요? 나가면 대화 내용을 더 이상 볼 수 없습니다.')) return;
    setBusy(true); setError('');
    try {
      await apiFetch(`/chat/rooms/${room.id}/members/me`, { method: 'DELETE' });
      await onLeft();
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  };

  return (
    <StaffModal
      title={`참여자 ${room.members.length}명`}
      onClose={onClose}
      footer={(
        <>
          <button className="sf-btn-del" onClick={leave} disabled={busy}>채팅방 나가기</button>
          <button className="sf-btn-cancel" onClick={onClose} disabled={busy}>닫기</button>
        </>
      )}
    >
      <div style={{ width: 420, maxWidth: '88vw' }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: '#172238', marginBottom: 8 }}>{title}</div>
        {canRename && (
          <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
            <input
              type="text" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="채팅방 이름"
              style={{ flex: 1, minWidth: 0, padding: '8px 12px', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 13, fontFamily: 'inherit' }}
            />
            <button className="sf-btn-ok" onClick={rename} disabled={busy} style={{ padding: '8px 14px' }}>이름 변경</button>
          </div>
        )}
        <div style={{ maxHeight: 300, overflowY: 'auto', border: '1px solid #e2e6ec', borderRadius: 6 }}>
          {room.members.map((m) => (
            <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 10, height: 52, padding: '0 12px', boxSizing: 'border-box', borderBottom: '1px solid #f0f2f5' }}>
              <Avatar name={m.username} src={m.profile_image_url} size={32} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#172238', lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {m.username}{m.id === meId && <span style={{ marginLeft: 6, fontSize: 11, color: '#1555a4', fontWeight: 700 }}>나</span>}
                </div>
                <div style={{ fontSize: 11, color: '#778090', lineHeight: 1.3, marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.email}</div>
              </div>
              <span style={{ flex: 'none', fontSize: 11, color: '#6b7a8d', whiteSpace: 'nowrap' }}>{ROLE_LABEL[m.role] || m.role}</span>
            </div>
          ))}
        </div>
        {error && <div style={{ fontSize: 12, color: '#e23b45', marginTop: 10 }}>{error}</div>}
        {notice && <div style={{ fontSize: 12, color: '#15803d', marginTop: 10 }}>{notice}</div>}
      </div>
    </StaffModal>
  );
}
