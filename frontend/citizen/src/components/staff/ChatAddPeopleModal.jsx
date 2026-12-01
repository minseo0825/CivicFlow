import { useState, useEffect } from 'react';
import StaffModal from './StaffModal';
import PeoplePicker from './PeoplePicker';
import { apiFetch, describeError } from '../../utils/staffApi';

const tabStyle = (on) => ({
  flex: 1, padding: '8px 0', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', borderRadius: 6,
  border: `1px solid ${on ? '#172238' : '#d1d5db'}`, background: on ? '#172238' : '#fff', color: on ? '#fff' : '#374151',
});
const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '10px 14px', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 14, fontFamily: 'inherit', background: '#fff' };
const labelStyle = { fontSize: 13, fontWeight: 700, display: 'block', marginBottom: 8, color: '#172238' };

// 팀 채팅 '+ 사람 추가': 현재 방에 추가 / 새 채팅방 만들기 (같은 부서 구성원 체크박스 복수 선택)
export default function ChatAddPeopleModal({ currentRoom, onClose, onDone }) {
  const hasRoom = !!currentRoom;
  const [mode, setMode] = useState(hasRoom ? 'current' : 'new');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState({ loading: true, error: '', list: [] });
  const [selected, setSelected] = useState([]);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    setPeople((p) => ({ ...p, loading: true, error: '' }));
    const params = new URLSearchParams();
    if (mode === 'current' && currentRoom) params.set('room_id', currentRoom.id);
    if (query) params.set('q', query);
    apiFetch(`/chat/candidates?${params.toString()}`)
      .then((list) => { if (!cancelled) setPeople({ loading: false, error: '', list }); })
      .catch((e) => { if (!cancelled) setPeople({ loading: false, error: describeError(e), list: [] }); });
    return () => { cancelled = true; };
  }, [mode, query, currentRoom && currentRoom.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const switchMode = (next) => { setMode(next); setSelected([]); setError(''); };
  const toggle = (id) => setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const toGroupFromDm = mode === 'current' && hasRoom && currentRoom.is_dm;
  const needsName = (mode === 'new' && selected.length >= 2) || toGroupFromDm;

  const submit = async () => {
    if (selected.length === 0) return setError('추가할 사람을 선택해주세요.');
    if (needsName && !name.trim()) return setError('채팅방 이름을 입력해주세요.');
    setSaving(true);
    setError('');
    try {
      const res = mode === 'new'
        ? await apiFetch('/chat/rooms', { method: 'POST', body: JSON.stringify({ member_ids: selected, name: name.trim() || undefined }) })
        : await apiFetch(`/chat/rooms/${currentRoom.id}/members`, { method: 'POST', body: JSON.stringify({ user_ids: selected, name: name.trim() || undefined }) });
      onDone(res.data.room_id, res.message);
    } catch (e) {
      setError(describeError(e));
      setSaving(false);
    }
  };

  return (
    <StaffModal
      title="사람 추가"
      onClose={onClose}
      footer={(
        <>
          <button className="sf-btn-cancel" onClick={onClose} disabled={saving}>취소</button>
          <button className="sf-btn-ok" onClick={submit} disabled={saving}>
            {saving ? '처리 중...' : mode === 'new' ? '채팅방 만들기' : toGroupFromDm ? '새 그룹 채팅방 만들기' : '추가'}
          </button>
        </>
      )}
    >
      <div style={{ width: 460, maxWidth: '88vw', padding: '4px 0' }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <button type="button" style={{ ...tabStyle(mode === 'current'), opacity: hasRoom ? 1 : 0.45, cursor: hasRoom ? 'pointer' : 'not-allowed' }} disabled={!hasRoom} onClick={() => switchMode('current')}>현재 방에 추가</button>
          <button type="button" style={tabStyle(mode === 'new')} onClick={() => switchMode('new')}>새 채팅방 만들기</button>
        </div>

        {toGroupFromDm && (
          <div style={{ fontSize: 12, color: '#1555a4', background: '#e8f0fb', padding: '8px 10px', borderRadius: 6, marginBottom: 12, lineHeight: 1.5 }}>
            1:1 대화에는 사람을 추가할 수 없어서, 기존 대화는 그대로 두고 <strong>새 그룹 채팅방</strong>이 만들어집니다.
          </div>
        )}

        <div style={{ marginBottom: 12 }}>
          <label style={labelStyle}>대화 상대 선택 <span style={{ color: '#e23b45' }}>*</span></label>
          <input style={{ ...inputStyle, marginBottom: 8 }} type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="이름 또는 이메일로 검색" />
          <PeoplePicker
            people={people.list}
            loading={people.loading}
            error={people.error}
            selectedIds={selected}
            onToggle={toggle}
            emptyText={query ? '검색 결과가 없습니다.' : '추가할 수 있는 사람이 없습니다.'}
          />
          <div style={{ fontSize: 11, color: '#778090', marginTop: 6 }}>
            선택된 사람 {selected.length}명 · 같은 부서의 부서 관리자와 민원 담당자만 표시되며, 본인과 이미 참여 중인 사람은 나타나지 않습니다.
          </div>
        </div>

        {needsName ? (
          <div style={{ marginBottom: 6 }}>
            <label style={labelStyle}>채팅방 이름 <span style={{ color: '#e23b45' }}>*</span></label>
            <input style={inputStyle} type="text" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="채팅방 이름을 입력하세요" />
          </div>
        ) : mode === 'new' && (
          <div style={{ fontSize: 12, color: '#778090', background: '#f7f8fa', padding: '8px 10px', borderRadius: 6 }}>
            1명만 선택하면 1:1 대화로 시작되고(이미 대화방이 있으면 그 방이 열립니다), 2명 이상 선택하면 이름을 정해 그룹 채팅방을 만듭니다.
          </div>
        )}

        {error && <div style={{ fontSize: 12, color: '#e23b45', marginTop: 10 }}>{error}</div>}
      </div>
    </StaffModal>
  );
}
