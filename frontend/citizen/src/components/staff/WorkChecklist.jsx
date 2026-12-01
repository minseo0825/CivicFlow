import { useState, useEffect, useCallback, useRef } from 'react';
import { API_BASE_URL as BASE_URL } from '../../config/api';
import '../../styles/workChecklist.css';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const getToken = () => sessionStorage.getItem('civicflow_token');

// API 호출 후 성공 시 응답 본문을, 실패 시 상태 코드가 담긴 에러를 던진다
async function api(path, options = {}) {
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
const describeError = (e) => {
  if (e instanceof TypeError) return '서버에 연결할 수 없습니다.';
  if (e.status === 404) return '서버에 업무 체크리스트 API가 없습니다 (404).';
  if (e.status === 401 || e.status === 403) return '로그인 또는 권한을 확인해주세요.';
  return e.message || '요청에 실패했습니다.';
};

// 선택한 날짜의 업무 체크리스트와 업무 메모 (계정별·날짜별로 DB에 저장)
export default function WorkChecklist({ date }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');

  const [memo, setMemo] = useState('');
  const [savedMemo, setSavedMemo] = useState('');
  const [memoLoading, setMemoLoading] = useState(true);
  const [memoError, setMemoError] = useState('');
  const [memoSaving, setMemoSaving] = useState(false);
  const [memoNotice, setMemoNotice] = useState('');

  const reqId = useRef(0);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    setLoading(true); setMemoLoading(true);
    setError(''); setMemoError(''); setActionError(''); setMemoNotice('');
    setEditingId(null);
    const [list, memoRes] = await Promise.allSettled([
      api(`/checklist?date=${date}`),
      api(`/checklist/memo?date=${date}`),
    ]);
    if (id !== reqId.current) return;
    if (list.status === 'fulfilled') { setItems(list.value); } else { setItems([]); setError(describeError(list.reason)); }
    if (memoRes.status === 'fulfilled') { setMemo(memoRes.value.content || ''); setSavedMemo(memoRes.value.content || ''); }
    else { setMemo(''); setSavedMemo(''); setMemoError(describeError(memoRes.reason)); }
    setLoading(false); setMemoLoading(false);
  }, [date]);

  useEffect(() => { load(); }, [load]);

  const todo = items.filter((it) => !it.is_done);
  const done = items.filter((it) => it.is_done);
  const total = items.length;
  const pct = total > 0 ? Math.round((done.length / total) * 100) : 0;
  const dateObj = new Date(`${date}T00:00:00`);
  const dateLabel = `${date.replace(/-/g, '.')} (${WEEK[dateObj.getDay()]})`;

  const replaceItem = (updated) => setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));

  const handleAdd = async () => {
    const title = newTitle.trim();
    if (!title || busy) return;
    setBusy(true); setActionError('');
    try {
      const res = await api('/checklist', { method: 'POST', body: JSON.stringify({ date, title }) });
      setItems((prev) => [...prev, res.data]);
      setNewTitle('');
    } catch (e) {
      setActionError(`업무를 추가하지 못했습니다. ${describeError(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (item) => {
    setActionError('');
    try {
      const res = await api(`/checklist/${item.id}`, { method: 'PATCH', body: JSON.stringify({ is_done: !item.is_done }) });
      replaceItem(res.data);
    } catch (e) {
      setActionError(`상태를 변경하지 못했습니다. ${describeError(e)}`);
    }
  };

  const handleSaveEdit = async (item) => {
    const title = editTitle.trim();
    if (!title) return setActionError('업무 내용을 입력해주세요.');
    setActionError('');
    try {
      const res = await api(`/checklist/${item.id}`, { method: 'PATCH', body: JSON.stringify({ title }) });
      replaceItem(res.data);
      setEditingId(null);
    } catch (e) {
      setActionError(`업무를 수정하지 못했습니다. ${describeError(e)}`);
    }
  };

  const handleDelete = async (item) => {
    setActionError('');
    try {
      await api(`/checklist/${item.id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      if (editingId === item.id) setEditingId(null);
    } catch (e) {
      setActionError(`업무를 삭제하지 못했습니다. ${describeError(e)}`);
    }
  };

  const handleSaveMemo = async () => {
    setMemoSaving(true); setMemoError(''); setMemoNotice('');
    try {
      await api('/checklist/memo', { method: 'PUT', body: JSON.stringify({ date, content: memo }) });
      setSavedMemo(memo);
      setMemoNotice('저장되었습니다.');
    } catch (e) {
      setMemoError(`메모를 저장하지 못했습니다. ${describeError(e)}`);
    } finally {
      setMemoSaving(false);
    }
  };

  const renderItem = (item) => (
    <li key={item.id} className={`wc-item${item.is_done ? ' done' : ''}`}>
      <input
        type="checkbox"
        className="wc-check"
        checked={!!item.is_done}
        onChange={() => handleToggle(item)}
        aria-label={`${item.title} 완료`}
      />
      {editingId === item.id ? (
        <>
          <input
            className="wc-edit-input"
            value={editTitle}
            maxLength={255}
            autoFocus
            onChange={(e) => setEditTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveEdit(item);
              if (e.key === 'Escape') setEditingId(null);
            }}
          />
          <button type="button" className="wc-act" onClick={() => handleSaveEdit(item)}>저장</button>
          <button type="button" className="wc-act" onClick={() => setEditingId(null)}>취소</button>
        </>
      ) : (
        <>
          <span className="wc-item-title" title={item.title}>{item.title}</span>
          <button type="button" className="wc-act" onClick={() => { setEditingId(item.id); setEditTitle(item.title); }}>수정</button>
          <button type="button" className="wc-act del" onClick={() => handleDelete(item)}>삭제</button>
        </>
      )}
    </li>
  );

  const memoDirty = memo !== savedMemo;

  return (
    <div className="s-card wc-card">
      <div className="wc-inner">
        <div className="wc-head">
          <span className="wc-title">업무 체크리스트</span>
          <span className="wc-date">{dateLabel}</span>
        </div>

        <div className="wc-progress">
          <div className="wc-progress-row">
            <span className="wc-progress-label">업무 달성률 <strong>{pct}%</strong></span>
            <span className="wc-progress-count">전체 {total}건 · 완료 {done.length}건</span>
          </div>
          <div className="wc-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="wc-bar-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="wc-add">
          <input
            className="wc-add-input"
            value={newTitle}
            maxLength={255}
            placeholder="할 업무를 입력하세요"
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleAdd(); }}
          />
          <button type="button" className="wc-add-btn" onClick={handleAdd} disabled={busy || !newTitle.trim()}>+ 추가</button>
        </div>
        {actionError && <div className="wc-error">{actionError}</div>}

        <div className="wc-list">
          {loading ? (
            <div className="wc-empty">불러오는 중...</div>
          ) : error ? (
            <div className="wc-empty wc-error">
              업무 목록을 불러오지 못했습니다. {error}
              <button type="button" className="wc-link" onClick={load}>다시 시도</button>
            </div>
          ) : total === 0 ? (
            <div className="wc-empty">등록된 업무가 없습니다.</div>
          ) : (
            <>
              <div className="wc-section">해야 할 업무 <span>{todo.length}</span></div>
              {todo.length === 0
                ? <div className="wc-none">남은 업무가 없습니다.</div>
                : <ul className="wc-items">{todo.map(renderItem)}</ul>}
              <div className="wc-section">완료한 업무 <span>{done.length}</span></div>
              {done.length === 0
                ? <div className="wc-none">완료한 업무가 없습니다.</div>
                : <ul className="wc-items">{done.map(renderItem)}</ul>}
            </>
          )}
        </div>

        <div className="wc-memo">
          <div className="wc-memo-head">
            <span className="wc-memo-title">업무 메모</span>
            <span className={`wc-memo-state${memoError ? ' err' : ''}`}>
              {memoError || memoNotice || (memoDirty ? '저장되지 않은 변경 사항이 있습니다.' : '')}
            </span>
          </div>
          <textarea
            className="wc-memo-text"
            value={memo}
            maxLength={5000}
            disabled={memoLoading}
            placeholder={memoLoading ? '불러오는 중...' : '이 날의 업무 메모를 입력하세요'}
            onChange={(e) => { setMemo(e.target.value); setMemoNotice(''); }}
          />
          <button type="button" className="wc-memo-btn" onClick={handleSaveMemo} disabled={memoSaving || memoLoading || !memoDirty}>
            {memoSaving ? '저장 중...' : '메모 저장'}
          </button>
        </div>
      </div>
    </div>
  );
}
