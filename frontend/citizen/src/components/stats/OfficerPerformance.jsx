import { useState } from 'react';
import Avatar from '../staff/Avatar';
import { fmtNum, fmtPct, fmtDuration, NO_DATA } from './statsFormat';

const COLUMNS = [
  { key: 'username', label: '담당자', get: (o) => o.username, text: true },
  { key: 'assigned', label: '전체 배정', get: (o) => o.assigned },
  { key: 'completed', label: '처리 완료', get: (o) => o.completed },
  { key: 'processing', label: '처리 중', get: (o) => o.processing },
  { key: 'waiting', label: '처리 대기', get: (o) => o.waiting },
  { key: 'completionRate', label: '처리율', get: (o) => o.completionRate },
  { key: 'avgDurationMs', label: '평균 처리 기간', get: (o) => o.avgDurationMs },
  { key: 'onTimeRate', label: '기한 준수율', get: (o) => o.onTimeRate },
  { key: 'overdue', label: '기한 초과', get: (o) => o.overdue },
];

// 값이 없는(null) 항목은 정렬 방향과 상관없이 맨 아래로 보낸다
const compare = (a, b, col, dir) => {
  const va = col.get(a);
  const vb = col.get(b);
  if (va === null && vb === null) return 0;
  if (va === null) return 1;
  if (vb === null) return -1;
  const r = col.text ? String(va).localeCompare(String(vb), 'ko') : va - vb;
  return dir === 'asc' ? r : -r;
};

// 담당자별 상세 성과 분석 테이블 (이름 검색, 항목별 오름차순·내림차순 정렬, 행 클릭 시 상세)
export default function OfficerPerformance({ officers, unassigned, onSelect }) {
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState({ key: 'assigned', dir: 'desc' });
  const col = COLUMNS.find((c) => c.key === sort.key);
  const keyword = search.trim().toLowerCase();
  const rows = officers
    .filter((o) => !keyword || o.username.toLowerCase().includes(keyword))
    .sort((a, b) => compare(a, b, col, sort.dir) || a.username.localeCompare(b.username, 'ko'));

  const toggleSort = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'username' ? 'asc' : 'desc' }));

  return (
    <div className="ds-officers">
      <div className="ds-officers-tools">
        <input type="text" className="ds-search" placeholder="담당자 이름 검색" value={search} onChange={(e) => setSearch(e.target.value)} />
        <span className="ds-officers-count">{rows.length}명{keyword ? ` / 전체 ${officers.length}명` : ''}{unassigned > 0 ? ` · 미배정 민원 ${fmtNum(unassigned)}건` : ''}</span>
      </div>
      <div className="ds-table-scroll">
        <table className="ds-table">
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.key} className={c.text ? 'left' : ''} aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" onClick={() => toggleSort(c.key)}>
                    {c.label}<span className={`ds-sort${sort.key === c.key ? ' on' : ''}`}>{sort.key === c.key ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={COLUMNS.length} className="ds-table-empty">{officers.length === 0 ? '소속 부서에 등록된 담당자가 없습니다' : '검색 결과가 없습니다'}</td></tr>
            ) : rows.map((o) => (
              <tr key={o.id} onClick={() => onSelect(o)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') onSelect(o); }}>
                <td className="left">
                  <span className="ds-person"><Avatar name={o.username} src={o.profile_image_url} size={30} /><span className="ds-person-name">{o.username}</span></span>
                </td>
                <td>{fmtNum(o.assigned)}건</td>
                <td>{fmtNum(o.completed)}건</td>
                <td>{fmtNum(o.processing)}건</td>
                <td>{fmtNum(o.waiting)}건</td>
                <td>
                  {o.completionRate === null ? <span className="ds-nodata">{NO_DATA}</span> : (
                    <span className="ds-rate">
                      <span className="ds-rate-bar"><span style={{ width: `${Math.min(100, o.completionRate * 100)}%` }} /></span>
                      <span className="ds-rate-val">{fmtPct(o.completionRate, 1)}</span>
                    </span>
                  )}
                </td>
                <td>{o.avgDurationMs === null ? <span className="ds-nodata">{NO_DATA}</span> : fmtDuration(o.avgDurationMs)}</td>
                <td>{o.onTimeRate === null ? <span className="ds-nodata">{NO_DATA}</span> : fmtPct(o.onTimeRate, 1)}</td>
                <td className={o.overdue > 0 ? 'ds-bad' : ''}>{fmtNum(o.overdue)}건</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
