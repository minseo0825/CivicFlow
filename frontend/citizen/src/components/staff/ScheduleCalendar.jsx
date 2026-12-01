import '../../styles/scheduleCalendar.css';

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const MAX_CHIPS = 2;

const TYPE_LABEL = { deadline: '마감 예정', task: '처리 예정', assigned: '신규 배정', memo: '메모' };

const STATUS = {
  overdue:    { label: '기한 초과', color: '#e23b45', bg: '#fef2f2' },
  planned:    { label: '처리 예정', color: '#d97706', bg: '#fef3c7' },
  processing: { label: '처리 중',   color: '#1555a4', bg: '#e8f0fb' },
  completed:  { label: '처리 완료', color: '#15803d', bg: '#e6f4ea' },
  memo:       { label: '메모',      color: '#6b7a8d', bg: '#eef1f5' },
  past:       { label: '지난 일정', color: '#6b7a8d', bg: '#eef1f5' },
};

// 관리자가 배정한 일정인지 (담당자 화면: assigned_by, 관리자 화면: 묶인 담당자 목록)
const isAssigned = (s) => !!(s.assigned_by || s.assignees);

// 담당자·배정자 정보와 상세 내용을 한 줄 요약으로 만든다
const metaText = (s) => {
  const parts = [];
  if (s.assignees) parts.push(`담당: ${s.assignees.map((a) => a.username).join(', ')}`);
  else if (s.assigned_by && s.assigner_name) parts.push(`배정: ${s.assigner_name}`);
  const extra = s.memo || s.complaint_title;
  if (extra) parts.push(extra);
  return parts.join(' · ');
};

const pad = (n) => String(n).padStart(2, '0');
const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (s) => s.schedule_date?.split('T')[0] || s.schedule_date;

// 일정의 실제 데이터(연결 민원 상태, 유형, 날짜)로 처리 상태를 판정한다
export const scheduleStatus = (s, todayStr) => {
  const d = dateOf(s);
  if (s.complaint_status === 'COMPLETED') return 'completed';
  if ((s.schedule_type === 'deadline' || s.complaint_id) && d < todayStr) return 'overdue';
  if (s.complaint_status === 'PROCESSING') return 'processing';
  if (s.schedule_type === 'memo') return 'memo';
  if (d < todayStr) return 'past';
  return 'planned';
};

// 월간 캘린더 + 하단 상세 일정 목록 (민원 담당자·부서 관리자 대시보드 공용)
export default function ScheduleCalendar({
  title, schedules, loading, error, onRetry,
  year, month, onPrev, onNext, onToday,
  selectedDate, onSelectDate, onAdd, onEdit, onDelete, canEdit,
}) {
  const todayStr = fmtDate(new Date());

  const byDate = {};
  schedules.forEach((s) => {
    const d = dateOf(s);
    (byDate[d] = byDate[d] || []).push(s);
  });

  const firstDay = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const prevDays = new Date(year, month - 1, 0).getDate();
  const cells = [];
  for (let i = firstDay - 1; i >= 0; i--) cells.push({ day: prevDays - i, cur: false });
  for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d, cur: true });
  while (cells.length % 7 !== 0) cells.push({ day: cells.length - daysInMonth - firstDay + 1, cur: false });

  const selList = byDate[selectedDate] || [];
  const selObj = new Date(`${selectedDate}T00:00:00`);
  const selLabel = `${selectedDate.replace(/-/g, '.')} (${WEEK[selObj.getDay()]})`;

  const todayList = byDate[todayStr] || [];
  const summary = [
    { label: '오늘 마감 예정 민원', color: '#e23b45', n: todayList.filter((s) => s.schedule_type === 'deadline').length },
    { label: '처리 예정 민원',     color: '#d97706', n: todayList.filter((s) => s.schedule_type === 'task').length },
    { label: '신규 배정 민원',     color: '#1555a4', n: todayList.filter((s) => s.schedule_type === 'assigned').length },
    { label: '기한 초과 민원',     color: '#9f1239', n: schedules.filter((s) => scheduleStatus(s, todayStr) === 'overdue').length },
  ].filter((x) => x.n > 0);

  return (
    <div className="sc-wrap">
      <div className="sc-head">
        <div className="sc-title">{title}</div>
        <div className="sc-nav">
          <button type="button" className="sc-nav-btn" onClick={onPrev} aria-label="이전 달">‹</button>
          <span className="sc-nav-label">{year}년 {month}월</span>
          <button type="button" className="sc-nav-btn" onClick={onNext} aria-label="다음 달">›</button>
          <button type="button" className="sc-today-btn" onClick={onToday}>오늘</button>
        </div>
        <button type="button" className="sc-add-btn" onClick={onAdd}>+ 일정 추가</button>
      </div>

      <div className="sc-cal">
        <div className="sc-week">
          {WEEK.map((w, i) => (
            <div key={w} className={`sc-week-cell${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}`}>{w}</div>
          ))}
        </div>
        <div className="sc-grid">
          {cells.map((c, i) => {
            const dateStr = c.cur ? `${year}-${pad(month)}-${pad(c.day)}` : null;
            const list = dateStr ? byDate[dateStr] || [] : [];
            const isToday = dateStr === todayStr;
            const isSel = dateStr === selectedDate;
            const cls = ['sc-cell', c.cur ? '' : 'other', isToday ? 'today' : '', isSel ? 'sel' : '',
              i % 7 === 0 ? 'sun' : '', i % 7 === 6 ? 'sat' : ''].filter(Boolean).join(' ');
            return (
              <div
                key={i}
                className={cls}
                role={c.cur ? 'button' : undefined}
                tabIndex={c.cur ? 0 : undefined}
                onClick={() => c.cur && onSelectDate(dateStr)}
                onKeyDown={(e) => { if (c.cur && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelectDate(dateStr); } }}
              >
                <div className="sc-num-row">
                  <span className="sc-num">{c.day}</span>
                  {isToday && <span className="sc-today-tag">오늘</span>}
                  {list.length > 0 && <span className="sc-count">{list.length}</span>}
                </div>
                <div className="sc-chips">
                  {list.slice(0, MAX_CHIPS).map((s) => {
                    const st = STATUS[scheduleStatus(s, todayStr)];
                    return (
                      <span key={s.id} className="sc-chip" style={{ color: st.color, background: st.bg, borderLeftColor: st.color }} title={s.title}>
                        {isAssigned(s) ? "◆ " : ""}{s.title}
                      </span>
                    );
                  })}
                  {list.length > MAX_CHIPS && <span className="sc-more">+{list.length - MAX_CHIPS}건</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="sc-detail">
        <div className="sc-detail-head">
          <span className="sc-detail-date">{selLabel} 일정</span>
          <span className="sc-detail-count">총 {selList.length}건</span>
        </div>

        {selectedDate === todayStr && summary.length > 0 && (
          <div className="sc-summary">
            {summary.map((x) => (
              <span key={x.label} className="sc-summary-item">
                <i style={{ background: x.color }} />{x.label} <strong>{x.n}건</strong>
              </span>
            ))}
          </div>
        )}

        {loading && !schedules.length ? (
          <div className="sc-empty">불러오는 중...</div>
        ) : error ? (
          <div className="sc-empty sc-error">
            일정을 불러오지 못했습니다. {error}
            <button type="button" className="sc-link" onClick={onRetry}>다시 시도</button>
          </div>
        ) : selList.length === 0 ? (
          <div className="sc-empty">등록된 일정이 없습니다.</div>
        ) : (
          <div className="sc-list">
            {selList.map((s) => {
              const st = STATUS[scheduleStatus(s, todayStr)];
              return (
                <div key={s.id} className="sc-item" style={{ borderLeftColor: st.color }}>
                  <div className="sc-item-main">
                    <div className="sc-item-title" title={s.title}>{s.title}</div>
                    {metaText(s) && <div className="sc-item-sub" title={metaText(s)}>{metaText(s)}</div>}
                  </div>
                  {isAssigned(s) && <span className="sc-assign-tag">배정</span>}
                  <span className="sc-type">{TYPE_LABEL[s.schedule_type] || TYPE_LABEL.memo}</span>
                  <span className="sc-status" style={{ color: st.color, background: st.bg }}>{st.label}</span>
                  <div className="sc-actions">
                    {(canEdit ? canEdit(s) : true) ? (
                      <>
                        <button type="button" className="sc-act" onClick={() => onEdit(s)}>수정</button>
                        <button type="button" className="sc-act del" onClick={() => onDelete(s)}>삭제</button>
                      </>
                    ) : (
                      <span className="sc-locked">관리자 배정</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
