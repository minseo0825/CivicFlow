import { createContext, useContext, useState, useEffect } from 'react';
import { API_BASE_URL as BASE_URL } from '../config/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadUserFromStorage();
  }, []);

  const loadUserFromStorage = () => {
    try {
      const savedUser = sessionStorage.getItem('civicflow_user');
      const savedToken = sessionStorage.getItem('civicflow_token');
      if (savedUser && savedToken) {
        const parsed = JSON.parse(savedUser);
        setUser(parsed);
        setIsAuthenticated(true);
        if (parsed.role === 'staff' || parsed.role === 'manager') refreshProfileImage(savedToken);
      }
    } catch (error) {
      sessionStorage.removeItem('civicflow_user');
      sessionStorage.removeItem('civicflow_token');
    } finally {
      setLoading(false);
    }
  };

  // 프로필 사진 주소를 상태와 저장소에 반영한다
  const updateProfileImage = (url) => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, profile_image_url: url || null };
      sessionStorage.setItem('civicflow_user', JSON.stringify(next));
      return next;
    });
  };

  // 새로고침 시 서버에 저장된 최신 프로필 사진을 다시 불러온다 (실패해도 기존 화면 유지)
  const refreshProfileImage = async (token) => {
    try {
      const res = await fetch(`${BASE_URL}/profile`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) updateProfileImage((await res.json()).profile_image_url);
    } catch (e) {
      /* 네트워크 오류는 무시 */
    }
  };

  const login = async (credentials) => {
    const { id, password } = credentials;
    try {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: id, password })
      });
      const data = await res.json();
      if (!res.ok) return { success: false, message: data.message };

      const roleMap = {
        CITIZEN: 'citizen',
        OFFICER: 'staff',
        ADMIN: 'manager'
      };

      const userData = {
        id: data.user.id,
        name: data.user.username,
        email: data.user.email,
        role: roleMap[data.user.role] || 'citizen',
        department_id: data.user.department_id ?? null,
        profile_image_url: data.user.profile_image_url ?? null,
      };

      setUser(userData);
      setIsAuthenticated(true);
      sessionStorage.setItem('civicflow_user', JSON.stringify(userData));
      sessionStorage.setItem('civicflow_token', data.token);

      return { success: true, user: userData };
    } catch (e) {
      return { success: false, message: '서버 연결 실패' };
    }
  };

  const logout = () => {
    setUser(null);
    setIsAuthenticated(false);
    sessionStorage.removeItem('civicflow_user');
    sessionStorage.removeItem('civicflow_token');
  };

  const register = async (userData) => {
    try {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: userData.name,
          email: userData.email,
          password: userData.password,
          role: userData.role.toUpperCase(),
          department_id: userData.department_id || null  // 추가!
        })
      });
      const data = await res.json();
      return { success: res.ok, message: data.message };
    } catch (e) {
      return { success: false, message: '서버 연결 실패' };
    }
  };

  const value = {
    user,
    isAuthenticated,
    loading,
    login,
    logout,
    updateProfileImage,
    register,
    loadUserFromStorage,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}