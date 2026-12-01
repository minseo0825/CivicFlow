import Avatar from './Avatar';

export const ROLE_LABEL = { ADMIN: '부서 관리자', OFFICER: '민원 담당자' };

// 같은 부서 구성원 선택 목록 (선택 버튼 → 프로필 사진 → 이름·이메일 → 역할, 행 전체 클릭으로 선택)
export default function PeoplePicker({ people, loading, error, selectedIds, onToggle, emptyText = '선택할 수 있는 사람이 없습니다.', maxHeight = 260 }) {
  const box = { maxHeight, overflowY: 'auto', border: '1px solid #e2e6ec', borderRadius: 6, background: '#fff' };
  const note = (color, text) => <div style={{ padding: 14, fontSize: 12, color, textAlign: 'center' }}>{text}</div>;

  return (
    <div role="listbox" aria-multiselectable="true" style={box}>
      {loading && people.length === 0 ? note('#9ca3af', '불러오는 중...')
        : error ? note('#e23b45', error)
        : people.length === 0 ? note('#9ca3af', emptyText)
        : people.map((p) => {
          const checked = selectedIds.includes(p.id);
          return (
            <div
              key={p.id}
              role="option"
              aria-selected={checked}
              tabIndex={0}
              onClick={() => onToggle(p.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(p.id); } }}
              style={{
                display: 'flex', alignItems: 'center', gap: 10, height: 52, padding: '0 12px', boxSizing: 'border-box',
                borderBottom: '1px solid #f0f2f5', cursor: 'pointer', background: checked ? '#eef4fc' : '#fff', transition: 'background .12s',
              }}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => {}}
                tabIndex={-1}
                aria-hidden="true"
                style={{ width: 16, height: 16, minWidth: 16, margin: 0, padding: 0, flex: 'none', accentColor: '#172238', cursor: 'pointer' }}
              />
              <Avatar name={p.username} src={p.profile_image_url} size={32} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#172238', lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.username}</div>
                <div style={{ fontSize: 11, color: '#778090', lineHeight: 1.3, marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.email}</div>
              </div>
              <span style={{ flex: 'none', fontSize: 11, color: '#6b7a8d', whiteSpace: 'nowrap' }}>{ROLE_LABEL[p.role] || p.role}</span>
            </div>
          );
        })}
    </div>
  );
}
