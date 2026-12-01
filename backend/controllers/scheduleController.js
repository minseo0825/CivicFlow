const crypto = require('crypto');
const db = require('../config/db');
const { getUserDeptId, getDeptOfficers, normalizeIds } = require('../services/deptAccess');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SCHEDULE_TYPES = ['deadline', 'task', 'assigned', 'memo'];
const TARGETS = ['self', 'individual', 'multiple', 'all'];

const SELECT_SCHEDULES = `
  SELECT s.*, c.title AS complaint_title, c.status AS complaint_status,
         ou.username AS officer_name, au.username AS assigner_name
  FROM officer_schedules s
  LEFT JOIN complaints c ON s.complaint_id = c.id
  LEFT JOIN users ou ON s.officer_id = ou.id
  LEFT JOIN users au ON s.assigned_by = au.id`;

// 날짜 문자열(YYYY-MM-DD) 검증
const isValidDate = (value) => typeof value === 'string' && DATE_RE.test(value) && !Number.isNaN(Date.parse(value));

// 요청 본문의 일정 공통 항목을 검증·정리한다 (오류가 있으면 error 문구를 돌려준다)
const parseScheduleBody = (body) => {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || !body.schedule_date) return { error: '제목과 날짜는 필수입니다.' };
  if (title.length > 255) return { error: '제목은 255자 이내로 입력해주세요.' };
  if (!isValidDate(body.schedule_date)) return { error: '날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)' };
  const type = body.schedule_type || 'task';
  if (!SCHEDULE_TYPES.includes(type)) return { error: '일정 유형이 올바르지 않습니다.' };
  const memo = typeof body.memo === 'string' && body.memo.trim() ? body.memo : null;
  return { value: { title, date: body.schedule_date, type, complaintId: body.complaint_id || null, memo } };
};

// 부서 관리자의 배정 대상(개별·복수·부서 전체)을 검증해 같은 부서 담당자 목록으로 돌려준다
const resolveAssignees = async (adminId, target, assigneeIds) => {
  const deptId = await getUserDeptId(adminId);
  if (!deptId) return { error: '소속 부서가 없습니다.' };
  if (target === 'all') {
    const officers = await getDeptOfficers(deptId);
    return officers.length ? { officers } : { error: '소속 부서에 등록된 담당자가 없습니다.' };
  }
  const ids = normalizeIds(assigneeIds);
  if (!ids || ids.length === 0) return { error: '일정을 배정할 담당자를 선택해주세요.' };
  if (target === 'individual' && ids.length !== 1) return { error: '개별 배정은 담당자 1명을 선택해야 합니다.' };
  const officers = await getDeptOfficers(deptId, ids);
  if (officers.length !== ids.length) return { error: '소속 부서의 담당자에게만 일정을 배정할 수 있습니다.', status: 403 };
  return { officers };
};

// 관련 민원이 실제로 있는지 확인
const complaintExists = async (complaintId, conn = db) => {
  if (!complaintId) return true;
  const [rows] = await conn.query('SELECT id FROM complaints WHERE id = ?', [complaintId]);
  return rows.length > 0;
};

// 배정·변경 알림을 담당자별로 1건씩 기존 notifications 에 저장한다
const insertNotifications = async (conn, { officerIds, kind, title, date, adminName, complaintId }) => {
  if (officerIds.length === 0) return;
  const label = kind === 'update' ? '일정 변경' : '일정 배정';
  const values = officerIds.map((id) => [
    id, 'schedule_assigned', `[${label}] ${title}`.slice(0, 255),
    `${date} · ${adminName || '부서 관리자'} 님이 ${kind === 'update' ? '일정을 수정했습니다.' : '일정을 배정했습니다.'}`.slice(0, 500),
    complaintId || null,
  ]);
  await conn.query('INSERT INTO notifications (recipient_id, noti_type, title, body, complaint_id) VALUES ?', [values]);
};

// 관리자 화면용: 같은 그룹으로 배정된 행을 한 건으로 합치고 담당자 목록을 붙인다
const collapseGroups = (rows) => {
  const groups = new Map();
  const out = [];
  rows.forEach((r) => {
    if (!r.assign_group_id) {
      out.push({ ...r, group_id: null, assignees: null });
      return;
    }
    let g = groups.get(r.assign_group_id);
    if (!g) {
      g = { ...r, group_id: r.assign_group_id, assignees: [] };
      groups.set(r.assign_group_id, g);
      out.push(g);
    }
    g.assignees.push({ id: r.officer_id, username: r.officer_name });
  });
  return out;
};

// 월별 일정 조회 (?year=2026&month=11) — 담당자는 본인 일정, 부서 관리자는 내 일정 + 내가 배정한 일정
const getSchedules = async (req, res) => {
  const { year, month, officer_id: officerIdParam } = req.query;
  try {
    let where = 's.officer_id = ?';
    const params = [req.user.id];
    let collapse = false;

    if (req.user.role === 'ADMIN') {
      if (officerIdParam) {
        const deptId = await getUserDeptId(req.user.id);
        const officers = deptId ? await getDeptOfficers(deptId, [Number(officerIdParam)]) : [];
        if (officers.length !== 1) return res.status(403).json({ message: '소속 부서 담당자의 일정만 조회할 수 있습니다.' });
        params[0] = officers[0].id;
      } else {
        where = '(s.officer_id = ? OR s.assigned_by = ?)';
        params.push(req.user.id);
        collapse = true;
      }
    }

    let query = `${SELECT_SCHEDULES} WHERE ${where}`;
    if (year && month) {
      query += ' AND YEAR(s.schedule_date) = ? AND MONTH(s.schedule_date) = ?';
      params.push(parseInt(year, 10), parseInt(month, 10));
    }
    query += ' ORDER BY s.schedule_date ASC, s.id ASC';

    const [rows] = await db.query(query, params);
    res.json(collapse ? collapseGroups(rows) : rows);
  } catch (err) {
    res.status(500).json({ message: '일정 조회 실패', error: err.message });
  }
};

// 일정 추가 — 담당자는 내 일정만, 부서 관리자는 내 일정 또는 소속 부서 담당자에게 배정
const createSchedule = async (req, res) => {
  const parsed = parseScheduleBody(req.body);
  if (parsed.error) return res.status(400).json({ message: parsed.error });
  const { title, date, type, complaintId, memo } = parsed.value;
  const target = req.user.role === 'ADMIN' ? (req.body.target || 'self') : 'self';
  if (!TARGETS.includes(target)) return res.status(400).json({ message: '배정 대상이 올바르지 않습니다.' });

  let conn;
  try {
    if (!(await complaintExists(complaintId))) return res.status(400).json({ message: '관련 민원을 찾을 수 없습니다.' });

    if (target === 'self') {
      const [result] = await db.query(
        `INSERT INTO officer_schedules (officer_id, title, schedule_date, schedule_type, complaint_id, memo)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [req.user.id, title, date, type, complaintId, memo]
      );
      const [[created]] = await db.query('SELECT * FROM officer_schedules WHERE id = ?', [result.insertId]);
      return res.status(201).json({ message: '일정 추가 완료', data: created });
    }

    const resolved = await resolveAssignees(req.user.id, target, req.body.assignee_ids);
    if (resolved.error) return res.status(resolved.status || 400).json({ message: resolved.error });

    const [[admin]] = await db.query('SELECT username FROM users WHERE id = ?', [req.user.id]);
    const groupId = crypto.randomUUID();
    const rows = resolved.officers.map((o) => [o.id, title, date, type, complaintId, memo, req.user.id, groupId]);

    // 담당자별 일정과 알림을 하나의 트랜잭션으로 저장 (중간 실패 시 전체 취소)
    conn = await db.getConnection();
    await conn.beginTransaction();
    await conn.query(
      `INSERT INTO officer_schedules (officer_id, title, schedule_date, schedule_type, complaint_id, memo, assigned_by, assign_group_id)
       VALUES ?`,
      [rows]
    );
    if (req.body.notify) {
      await insertNotifications(conn, { officerIds: resolved.officers.map((o) => o.id), kind: 'assign', title, date, adminName: admin?.username, complaintId });
    }
    await conn.commit();
    res.status(201).json({ message: '일정 배정 완료', data: { group_id: groupId, count: resolved.officers.length } });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    res.status(500).json({ message: '일정 추가 실패', error: err.message });
  } finally {
    if (conn) conn.release();
  }
};

// 내 일정(본인이 직접 등록한 일정) 조회 — 관리자가 배정한 일정이면 reason 을 돌려준다
const loadOwnSchedule = async (id, userId) => {
  const [[row]] = await db.query('SELECT * FROM officer_schedules WHERE id = ?', [id]);
  if (!row || row.officer_id !== userId) return { status: 404, message: '일정 없음 또는 권한 없음' };
  if (row.assigned_by) return { status: 403, message: '관리자가 배정한 일정은 수정하거나 삭제할 수 없습니다.' };
  return { row };
};

// 일정 수정 — 내 일정은 숫자 ID, 관리자가 배정한 일정은 그룹 ID(UUID) 로 수정
const updateSchedule = async (req, res) => {
  const idParam = req.params.id;
  const parsed = parseScheduleBody(req.body);
  if (parsed.error) return res.status(400).json({ message: parsed.error });
  const { title, date, type, complaintId, memo } = parsed.value;

  if (UUID_RE.test(idParam)) {
    if (req.user.role !== 'ADMIN') return res.status(403).json({ message: '관리자가 배정한 일정은 수정할 수 없습니다.' });
    return updateAssignedGroup(req, res, idParam, { title, date, type, complaintId, memo });
  }

  try {
    const own = await loadOwnSchedule(idParam, req.user.id);
    if (own.message) return res.status(own.status).json({ message: own.message });
    if (!(await complaintExists(complaintId))) return res.status(400).json({ message: '관련 민원을 찾을 수 없습니다.' });
    await db.query(
      `UPDATE officer_schedules SET title = ?, schedule_date = ?, schedule_type = ?, complaint_id = ?, memo = ? WHERE id = ?`,
      [title, date, type, complaintId, memo, idParam]
    );
    const [[updated]] = await db.query('SELECT * FROM officer_schedules WHERE id = ?', [idParam]);
    res.json({ message: '일정 수정 완료', data: updated });
  } catch (err) {
    res.status(500).json({ message: '일정 수정 실패', error: err.message });
  }
};

// 배정 일정 그룹 수정: 모든 담당자 행에 반영하고 담당자 추가·제거도 처리 (트랜잭션)
const updateAssignedGroup = async (req, res, groupId, fields) => {
  const { title, date, type, complaintId, memo } = fields;
  let conn;
  try {
    const [existing] = await db.query(
      'SELECT id, officer_id FROM officer_schedules WHERE assign_group_id = ? AND assigned_by = ?',
      [groupId, req.user.id]
    );
    if (existing.length === 0) return res.status(404).json({ message: '일정 없음 또는 권한 없음' });
    if (!(await complaintExists(complaintId))) return res.status(400).json({ message: '관련 민원을 찾을 수 없습니다.' });

    let officers = null;
    if (req.body.target) {
      if (!['individual', 'multiple', 'all'].includes(req.body.target)) return res.status(400).json({ message: '배정 대상이 올바르지 않습니다.' });
      const resolved = await resolveAssignees(req.user.id, req.body.target, req.body.assignee_ids);
      if (resolved.error) return res.status(resolved.status || 400).json({ message: resolved.error });
      officers = resolved.officers;
    }

    const existingIds = existing.map((r) => r.officer_id);
    const nextIds = officers ? officers.map((o) => o.id) : existingIds;
    const removeRowIds = existing.filter((r) => !nextIds.includes(r.officer_id)).map((r) => r.id);
    const addIds = nextIds.filter((id) => !existingIds.includes(id));
    const keptIds = nextIds.filter((id) => existingIds.includes(id));
    const [[admin]] = await db.query('SELECT username FROM users WHERE id = ?', [req.user.id]);

    conn = await db.getConnection();
    await conn.beginTransaction();
    await conn.query(
      `UPDATE officer_schedules SET title = ?, schedule_date = ?, schedule_type = ?, complaint_id = ?, memo = ?
       WHERE assign_group_id = ? AND assigned_by = ?`,
      [title, date, type, complaintId, memo, groupId, req.user.id]
    );
    if (removeRowIds.length) await conn.query('DELETE FROM officer_schedules WHERE id IN (?)', [removeRowIds]);
    if (addIds.length) {
      await conn.query(
        `INSERT INTO officer_schedules (officer_id, title, schedule_date, schedule_type, complaint_id, memo, assigned_by, assign_group_id) VALUES ?`,
        [addIds.map((id) => [id, title, date, type, complaintId, memo, req.user.id, groupId])]
      );
    }
    if (req.body.notify) {
      await insertNotifications(conn, { officerIds: addIds, kind: 'assign', title, date, adminName: admin?.username, complaintId });
      await insertNotifications(conn, { officerIds: keptIds, kind: 'update', title, date, adminName: admin?.username, complaintId });
    }
    await conn.commit();
    res.json({ message: '일정 수정 완료', data: { group_id: groupId, count: nextIds.length } });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    res.status(500).json({ message: '일정 수정 실패', error: err.message });
  } finally {
    if (conn) conn.release();
  }
};

// 일정 삭제 — 내 일정은 숫자 ID, 관리자가 배정한 일정은 그룹 ID(UUID) 로 모든 담당자 행을 함께 삭제
const deleteSchedule = async (req, res) => {
  const idParam = req.params.id;
  try {
    if (UUID_RE.test(idParam)) {
      if (req.user.role !== 'ADMIN') return res.status(403).json({ message: '관리자가 배정한 일정은 삭제할 수 없습니다.' });
      const [result] = await db.query(
        'DELETE FROM officer_schedules WHERE assign_group_id = ? AND assigned_by = ?',
        [idParam, req.user.id]
      );
      if (result.affectedRows === 0) return res.status(404).json({ message: '일정 없음 또는 권한 없음' });
      return res.json({ message: '일정 삭제 완료' });
    }

    const own = await loadOwnSchedule(idParam, req.user.id);
    if (own.message) return res.status(own.status).json({ message: own.message });
    await db.query('DELETE FROM officer_schedules WHERE id = ? AND officer_id = ? AND assigned_by IS NULL', [idParam, req.user.id]);
    res.json({ message: '일정 삭제 완료' });
  } catch (err) {
    res.status(500).json({ message: '일정 삭제 실패', error: err.message });
  }
};

module.exports = { getSchedules, createSchedule, updateSchedule, deleteSchedule };
