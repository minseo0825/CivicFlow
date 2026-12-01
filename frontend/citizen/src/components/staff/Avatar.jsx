import { useState, useEffect } from 'react';

// 프로필 사진이 있으면 사진을, 없으면 이름 첫 글자를 원형으로 표시한다
export default function Avatar({ name, src, size = 32, style }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);

  const base = { width: size, height: size, borderRadius: '50%', flexShrink: 0 };
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name ? `${name} 프로필` : '프로필'}
        onError={() => setFailed(true)}
        style={{ ...base, objectFit: 'cover', display: 'block', background: '#e8f0fb', ...style }}
      />
    );
  }
  return (
    <span
      aria-label={name ? `${name} 프로필` : '프로필'}
      style={{
        ...base, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        background: '#e8f0fb', color: '#1555a4', fontWeight: 800, fontSize: Math.round(size * 0.42), lineHeight: 1, ...style,
      }}
    >
      {(name || '?').trim().charAt(0)}
    </span>
  );
}
