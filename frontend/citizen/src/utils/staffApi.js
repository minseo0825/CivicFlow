import { API_BASE_URL as BASE_URL } from '../config/api';

const getToken = () => sessionStorage.getItem('civicflow_token');

// API 호출 후 성공 시 응답 본문을, 실패 시 상태 코드가 담긴 에러를 던진다
export async function apiFetch(path, options = {}) {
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
export const describeError = (e) => {
  if (e instanceof TypeError) return '서버에 연결할 수 없습니다.';
  if (e.status === 404) return '서버에 해당 API가 없습니다 (404).';
  if (e.status === 401 || e.status === 403) return e.message || '로그인 또는 권한을 확인해주세요.';
  return e.message || '요청에 실패했습니다.';
};

// 부서원 근무 상태 표시 정보 (등록이 없으면 none = 미등록)
export const WORK_STATUS_META = {
  working: { label: '근무 중', color: '#15803d', bg: '#e6f4ea' },
  trip:    { label: '출장',   color: '#1555a4', bg: '#e8f0fb' },
  leave:   { label: '휴가',   color: '#d97706', bg: '#fef3c7' },
  none:    { label: '미등록', color: '#6b7a8d', bg: '#eef1f5' },
};

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

// 'YYYY-MM-DD' -> '2026.12.01 (화)'
export const formatDateLabel = (date) => {
  const d = new Date(`${date}T00:00:00`);
  return `${date.replace(/-/g, '.')} (${WEEK[d.getDay()]})`;
};
