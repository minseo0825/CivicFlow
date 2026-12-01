import { useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { API_BASE_URL as BASE_URL } from '../../config/api';
import Avatar from './Avatar';

const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
const getToken = () => sessionStorage.getItem('civicflow_token');

// 설정 화면의 프로필 사진 등록·변경·삭제 (본인 계정만)
export default function ProfilePhotoEditor() {
  const { user, updateProfileImage } = useAuth();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ error: false, text: '' });

  const fail = (text) => setMessage({ error: true, text });

  // 서버 응답을 읽어 성공이면 본문을, 실패면 서버 메시지로 에러를 던진다
  const request = async (path, options) => {
    const res = await fetch(`${BASE_URL}${path}`, { ...options, headers: { Authorization: `Bearer ${getToken()}` } });
    let body = null;
    try { body = await res.json(); } catch (e) { body = null; }
    if (!res.ok) throw new Error(body?.message || `요청 실패 (${res.status})`);
    return body;
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ALLOWED.includes(file.type)) return fail('JPG, PNG, WEBP 이미지만 등록할 수 있습니다.');
    if (file.size > MAX_SIZE) return fail('프로필 사진은 5MB 이하만 등록할 수 있습니다.');
    setBusy(true);
    setMessage({ error: false, text: '' });
    try {
      const form = new FormData();
      form.append('image', file);
      const res = await request('/profile/image', { method: 'POST', body: form });
      updateProfileImage(res.data.profile_image_url);
      setMessage({ error: false, text: '프로필 사진이 등록되었습니다.' });
    } catch (err) {
      fail(err instanceof TypeError ? '서버에 연결할 수 없습니다.' : err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm('프로필 사진을 삭제할까요?')) return;
    setBusy(true);
    setMessage({ error: false, text: '' });
    try {
      await request('/profile/image', { method: 'DELETE' });
      updateProfileImage(null);
      setMessage({ error: false, text: '프로필 사진이 삭제되었습니다.' });
    } catch (err) {
      fail(err instanceof TypeError ? '서버에 연결할 수 없습니다.' : err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, flexShrink: 0, width: 84 }}>
      <Avatar name={user?.name} src={user?.profile_image_url} size={48} style={{ border: '2px solid #d1d5db', boxSizing: 'border-box' }} />
      <div style={{ display: 'flex', gap: 8, fontSize: 11 }}>
        <span
          role="button"
          onClick={() => !busy && fileRef.current?.click()}
          style={{ color: '#1555a4', cursor: busy ? 'default' : 'pointer', whiteSpace: 'nowrap', opacity: busy ? 0.5 : 1 }}
        >
          {busy ? '처리 중...' : user?.profile_image_url ? '변경' : '사진 등록'}
        </span>
        {user?.profile_image_url && !busy && (
          <span role="button" onClick={handleDelete} style={{ color: '#e23b45', cursor: 'pointer', whiteSpace: 'nowrap' }}>삭제</span>
        )}
      </div>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} style={{ display: 'none' }} />
      {message.text && (
        <div style={{ fontSize: 10, lineHeight: 1.4, textAlign: 'center', color: message.error ? '#e23b45' : '#15803d' }}>{message.text}</div>
      )}
    </div>
  );
}
