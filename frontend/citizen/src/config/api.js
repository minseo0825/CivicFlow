// 백엔드 API 주소 (개발 모드: 로컬 서버, 배포 빌드: Railway 운영 서버, VITE_API_URL 로 직접 지정 가능)
export const API_BASE_URL = import.meta.env.VITE_API_URL
  || (import.meta.env.DEV ? 'http://localhost:3000/api' : 'https://civicflow-production.up.railway.app/api');

// AI 이미지 분석 API 주소 (따로 지정하지 않으면 API_BASE_URL 사용)
export const AI_API_BASE_URL = import.meta.env.VITE_AI_API_URL || API_BASE_URL;
