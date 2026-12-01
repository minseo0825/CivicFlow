const db = require('../config/db');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ITEM_COLUMNS = 'id, task_date, title, is_done, completed_at, created_at';

// 날짜 문자열(YYYY-MM-DD) 검증
const isValidDate = (value) => typeof value === 'string' && DATE_RE.test(value) && !Number.isNaN(Date.parse(value));

// 선택한 날짜의 업무 목록 조회 (로그인한 계정 본인 것만)
const getChecklist = async (req, res) => {
  const { date } = req.query;
  if (!isValidDate(date)) return res.status(400).json({ message: '날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)' });
  try {
    const [rows] = await db.query(
      `SELECT ${ITEM_COLUMNS} FROM work_checklist_items
       WHERE user_id = ? AND task_date = ?
       ORDER BY is_done ASC, id ASC`,
      [req.user.id, date]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: '업무 목록 조회 실패', error: err.message });
  }
};

// 업무 추가
const createChecklistItem = async (req, res) => {
  const { date, title } = req.body;
  const trimmed = typeof title === 'string' ? title.trim() : '';
  if (!isValidDate(date)) return res.status(400).json({ message: '날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)' });
  if (!trimmed) return res.status(400).json({ message: '업무 내용을 입력해주세요.' });
  if (trimmed.length > 255) return res.status(400).json({ message: '업무 내용은 255자 이내로 입력해주세요.' });
  try {
    const [result] = await db.query(
      'INSERT INTO work_checklist_items (user_id, task_date, title) VALUES (?, ?, ?)',
      [req.user.id, date, trimmed]
    );
    const [[created]] = await db.query(`SELECT ${ITEM_COLUMNS} FROM work_checklist_items WHERE id = ?`, [result.insertId]);
    res.status(201).json({ message: '업무 추가 완료', data: created });
  } catch (err) {
    res.status(500).json({ message: '업무 추가 실패', error: err.message });
  }
};

// 업무 수정 (제목 변경, 완료·해제)
const updateChecklistItem = async (req, res) => {
  const id = Number(req.params.id);
  const { title, is_done } = req.body;
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: '잘못된 업무 번호입니다.' });

  const sets = [];
  const params = [];
  if (title !== undefined) {
    const trimmed = typeof title === 'string' ? title.trim() : '';
    if (!trimmed) return res.status(400).json({ message: '업무 내용을 입력해주세요.' });
    if (trimmed.length > 255) return res.status(400).json({ message: '업무 내용은 255자 이내로 입력해주세요.' });
    sets.push('title = ?');
    params.push(trimmed);
  }
  if (is_done !== undefined) {
    const done = is_done === true || is_done === 1 || is_done === '1';
    sets.push('is_done = ?');
    params.push(done ? 1 : 0);
    sets.push(done ? 'completed_at = NOW()' : 'completed_at = NULL');
  }
  if (sets.length === 0) return res.status(400).json({ message: '변경할 내용이 없습니다.' });

  try {
    const [result] = await db.query(
      `UPDATE work_checklist_items SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`,
      [...params, id, req.user.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ message: '업무 없음 또는 권한 없음' });
    const [[updated]] = await db.query(`SELECT ${ITEM_COLUMNS} FROM work_checklist_items WHERE id = ?`, [id]);
    res.json({ message: '업무 수정 완료', data: updated });
  } catch (err) {
    res.status(500).json({ message: '업무 수정 실패', error: err.message });
  }
};

// 업무 삭제
const deleteChecklistItem = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: '잘못된 업무 번호입니다.' });
  try {
    const [result] = await db.query(
      'DELETE FROM work_checklist_items WHERE id = ? AND user_id = ?',
      [id, req.user.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ message: '업무 없음 또는 권한 없음' });
    res.json({ message: '업무 삭제 완료' });
  } catch (err) {
    res.status(500).json({ message: '업무 삭제 실패', error: err.message });
  }
};

// 날짜별 업무 메모 조회
const getDailyMemo = async (req, res) => {
  const { date } = req.query;
  if (!isValidDate(date)) return res.status(400).json({ message: '날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)' });
  try {
    const [rows] = await db.query(
      'SELECT content, updated_at FROM work_daily_memos WHERE user_id = ? AND memo_date = ?',
      [req.user.id, date]
    );
    res.json({ date, content: rows[0]?.content ?? '', updated_at: rows[0]?.updated_at ?? null });
  } catch (err) {
    res.status(500).json({ message: '업무 메모 조회 실패', error: err.message });
  }
};

// 날짜별 업무 메모 저장 (있으면 수정, 비우면 삭제)
const saveDailyMemo = async (req, res) => {
  const { date, content } = req.body;
  if (!isValidDate(date)) return res.status(400).json({ message: '날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)' });
  if (typeof content !== 'string') return res.status(400).json({ message: '메모 내용이 올바르지 않습니다.' });
  if (content.length > 5000) return res.status(400).json({ message: '메모는 5000자 이내로 입력해주세요.' });
  try {
    if (content.trim() === '') {
      await db.query('DELETE FROM work_daily_memos WHERE user_id = ? AND memo_date = ?', [req.user.id, date]);
      return res.json({ message: '메모 저장 완료', data: { date, content: '' } });
    }
    await db.query(
      `INSERT INTO work_daily_memos (user_id, memo_date, content) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE content = VALUES(content)`,
      [req.user.id, date, content]
    );
    res.json({ message: '메모 저장 완료', data: { date, content } });
  } catch (err) {
    res.status(500).json({ message: '업무 메모 저장 실패', error: err.message });
  }
};

module.exports = {
  getChecklist, createChecklistItem, updateChecklistItem, deleteChecklistItem,
  getDailyMemo, saveDailyMemo,
};
