const db = require('../config/db');

// 업무 알림 목록 조회 (부서 관리자 — 보낸 알림)
const getSentWorkNotifications = async (req, res) => {
  const senderId = req.user.id;
  try {
    const [rows] = await db.query(
      `SELECT wn.*,
              MAX(c.title) AS complaint_title,
              COUNT(wnr.id) AS total_recipients,
              SUM(CASE WHEN wnr.status = 'unread' THEN 1 ELSE 0 END) AS unread_count,
              SUM(CASE WHEN wnr.status = 'read' THEN 1 ELSE 0 END) AS read_count,
              SUM(CASE WHEN wnr.status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_count,
              SUM(CASE WHEN wnr.status = 'completed' THEN 1 ELSE 0 END) AS completed_count
       FROM work_notifications wn
       LEFT JOIN complaints c ON wn.complaint_id = c.id
       LEFT JOIN work_notification_recipients wnr ON wn.id = wnr.work_noti_id
       WHERE wn.sender_id = ?
       GROUP BY wn.id
       ORDER BY wn.created_at DESC
       LIMIT 20`,
      [senderId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: '보낸 알림 조회 실패', error: err.message });
  }
};

// 업무 알림 상세 조회
const getWorkNotificationDetail = async (req, res) => {
  const { id } = req.params;
  try {
    const [[noti]] = await db.query(
      `SELECT wn.*, c.title AS complaint_title, u.username AS sender_name
       FROM work_notifications wn
       LEFT JOIN complaints c ON wn.complaint_id = c.id
       LEFT JOIN users u ON wn.sender_id = u.id
       WHERE wn.id = ?`,
      [id]
    );
    if (!noti) return res.status(404).json({ message: '알림 없음' });
    const [recipients] = await db.query(
      `SELECT wnr.*, u.username AS recipient_name
       FROM work_notification_recipients wnr
       LEFT JOIN users u ON wnr.recipient_id = u.id
       WHERE wnr.work_noti_id = ?`,
      [id]
    );

    // 발송자 본인 또는 수신자 본인만 조회 가능 (수신자에게는 본인 상태만 공개)
    if (req.user.role === 'ADMIN') {
      if (noti.sender_id !== req.user.id) return res.status(403).json({ message: '권한 없음' });
      return res.json({ ...noti, recipients });
    }
    const mine = recipients.filter((r) => r.recipient_id === req.user.id);
    if (mine.length === 0) return res.status(403).json({ message: '권한 없음' });
    res.json({ ...noti, recipients: mine });
  } catch (err) {
    res.status(500).json({ message: '상세 조회 실패', error: err.message });
  }
};

// 받은 알림 목록 (민원 담당자)
const getReceivedWorkNotifications = async (req, res) => {
  const recipientId = req.user.id;
  try {
    const [rows] = await db.query(
      `SELECT wn.*, wnr.status, wnr.read_at, wnr.started_at, wnr.completed_at,
              u.username AS sender_name, c.title AS complaint_title
       FROM work_notification_recipients wnr
       JOIN work_notifications wn ON wnr.work_noti_id = wn.id
       LEFT JOIN users u ON wn.sender_id = u.id
       LEFT JOIN complaints c ON wn.complaint_id = c.id
       WHERE wnr.recipient_id = ?
       ORDER BY wn.created_at DESC
       LIMIT 20`,
      [recipientId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: '받은 알림 조회 실패', error: err.message });
  }
};

// 업무 알림 발송
const sendWorkNotification = async (req, res) => {
  const senderId = req.user.id;
  const { title, content, complaint_id, due_date, priority, recipient_ids } = req.body;
  if (!title || !content || !Array.isArray(recipient_ids) || recipient_ids.length === 0) {
    return res.status(400).json({ message: '필수 항목을 입력해주세요.' });
  }
  if (priority && !['normal', 'important', 'urgent'].includes(priority)) {
    return res.status(400).json({ message: '중요도 값이 올바르지 않습니다.' });
  }
  const recipientIds = [...new Set(recipient_ids.map(Number))];
  if (recipientIds.some((id) => !Number.isInteger(id) || id <= 0)) {
    return res.status(400).json({ message: '수신자 정보가 올바르지 않습니다.' });
  }

  let conn;
  try {
    const [[sender]] = await db.query('SELECT department_id FROM users WHERE id = ?', [senderId]);
    if (!sender?.department_id) {
      return res.status(400).json({ message: '소속 부서가 없습니다.' });
    }

    // 수신자는 발송자와 같은 부서의 민원 담당자만 허용
    const [validOfficers] = await db.query(
      `SELECT id FROM users WHERE role = 'OFFICER' AND department_id = ? AND id IN (?)`,
      [sender.department_id, recipientIds]
    );
    if (validOfficers.length !== recipientIds.length) {
      return res.status(400).json({ message: '소속 부서의 담당자만 수신자로 선택할 수 있습니다.' });
    }

    // 알림·수신자·일반 알림 저장을 하나의 트랜잭션으로 처리 (중간 실패 시 전체 취소)
    conn = await db.getConnection();
    await conn.beginTransaction();
    const [result] = await conn.query(
      `INSERT INTO work_notifications (sender_id, department_id, title, content, complaint_id, due_date, priority)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [senderId, sender.department_id, title, content, complaint_id || null, due_date || null, priority || 'normal']
    );
    const workNotiId = result.insertId;
    for (const recipientId of recipientIds) {
      await conn.query(
        `INSERT INTO work_notification_recipients (work_noti_id, recipient_id) VALUES (?, ?)`,
        [workNotiId, recipientId]
      );
      await conn.query(
        `INSERT INTO notifications (recipient_id, noti_type, title, body, complaint_id)
         VALUES (?, 'work_order', ?, ?, ?)`,
        [
          recipientId,
          `[${priority === 'urgent' ? '긴급' : priority === 'important' ? '중요' : '일반'}] ${title}`,
          content.length > 100 ? content.slice(0, 100) + '...' : content,
          complaint_id || null
        ]
      );
    }
    await conn.commit();
    res.status(201).json({ message: '업무 알림 발송 완료', id: workNotiId });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    res.status(500).json({ message: '발송 실패', error: err.message });
  } finally {
    if (conn) conn.release();
  }
};

// 업무 알림 수정
const updateWorkNotification = async (req, res) => {
  const { id } = req.params;
  const senderId = req.user.id;
  const { title, content, due_date, priority } = req.body;
  try {
    const [result] = await db.query(
      `UPDATE work_notifications SET title = ?, content = ?, due_date = ?, priority = ?
       WHERE id = ? AND sender_id = ?`,
      [title, content, due_date || null, priority || 'normal', id, senderId]
    );
    if (result.affectedRows === 0) return res.status(404).json({ message: '알림 없음 또는 권한 없음' });
    res.json({ message: '수정 완료' });
  } catch (err) {
    res.status(500).json({ message: '수정 실패', error: err.message });
  }
};

// 업무 알림 삭제
const deleteWorkNotification = async (req, res) => {
  const { id } = req.params;
  const senderId = req.user.id;
  try {
    const [result] = await db.query(
      'DELETE FROM work_notifications WHERE id = ? AND sender_id = ?',
      [id, senderId]
    );
    if (result.affectedRows === 0) return res.status(404).json({ message: '알림 없음 또는 권한 없음' });
    res.json({ message: '삭제 완료' });
  } catch (err) {
    res.status(500).json({ message: '삭제 실패', error: err.message });
  }
};

// 업무 상태 변경 (담당자)
const updateWorkStatus = async (req, res) => {
  const { id } = req.params;
  const recipientId = req.user.id;
  const { status } = req.body;
  const validStatuses = ['read', 'in_progress', 'completed'];
  if (!validStatuses.includes(status)) return res.status(400).json({ message: '잘못된 상태값' });
  try {
    const timeField = status === 'read' ? 'read_at' : status === 'in_progress' ? 'started_at' : 'completed_at';
    const [result] = await db.query(
      `UPDATE work_notification_recipients SET status = ?, ${timeField} = NOW()
       WHERE work_noti_id = ? AND recipient_id = ?`,
      [status, id, recipientId]
    );
    if (result.affectedRows === 0) return res.status(404).json({ message: '알림 없음 또는 권한 없음' });
    res.json({ message: '상태 변경 완료' });
  } catch (err) {
    res.status(500).json({ message: '상태 변경 실패', error: err.message });
  }
};

// 부서 담당자 목록 조회
const getDeptOfficers = async (req, res) => {
  const senderId = req.user.id;
  try {
    const [[sender]] = await db.query('SELECT department_id FROM users WHERE id = ?', [senderId]);
    if (!sender?.department_id) return res.status(400).json({ message: '소속 부서가 없습니다.' });
    const [officers] = await db.query(
      `SELECT id, username, email FROM users WHERE role = 'OFFICER' AND department_id = ?`,
      [sender.department_id]
    );
    res.json(officers);
  } catch (err) {
    res.status(500).json({ message: '담당자 목록 조회 실패', error: err.message });
  }
};

// 부서 통계 조회
const getDeptStats = async (req, res) => {
  const senderId = req.user.id;
  try {
    const [[sender]] = await db.query('SELECT department_id FROM users WHERE id = ?', [senderId]);
    if (!sender?.department_id) return res.status(400).json({ message: '소속 부서가 없습니다.' });
    const deptId = sender.department_id;
    const [[thisMonth]] = await db.query(
      `SELECT COUNT(*) AS cnt FROM complaints WHERE department_id = ? AND MONTH(created_at) = MONTH(NOW()) AND YEAR(created_at) = YEAR(NOW())`,
      [deptId]
    );
    const [[lastMonth]] = await db.query(
      `SELECT COUNT(*) AS cnt FROM complaints WHERE department_id = ? AND MONTH(created_at) = MONTH(NOW() - INTERVAL 1 MONTH) AND YEAR(created_at) = YEAR(NOW() - INTERVAL 1 MONTH)`,
      [deptId]
    );
    const [statusStats] = await db.query(
      `SELECT status, COUNT(*) AS cnt FROM complaints WHERE department_id = ? GROUP BY status`,
      [deptId]
    );
    const [[unassigned]] = await db.query(
      `SELECT COUNT(*) AS cnt FROM complaints WHERE department_id = ? AND assigned_to IS NULL AND status != 'COMPLETED'`,
      [deptId]
    );
    const [officerStats] = await db.query(
      `SELECT u.id, u.username,
              COUNT(c.id) AS total,
              SUM(CASE WHEN c.status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed,
              SUM(CASE WHEN c.status = 'PROCESSING' THEN 1 ELSE 0 END) AS processing
       FROM users u
       LEFT JOIN complaints c ON c.assigned_to = u.id
       WHERE u.department_id = ? AND u.role = 'OFFICER'
       GROUP BY u.id, u.username`,
      [deptId]
    );
    const total = statusStats.reduce((s, r) => s + Number(r.cnt), 0);
    const completed = Number(statusStats.find(r => r.status === 'COMPLETED')?.cnt || 0);
    const processing = Number(statusStats.find(r => r.status === 'PROCESSING')?.cnt || 0);
    const waiting = statusStats.filter(r => ['SUBMITTED', 'ASSIGNED'].includes(r.status)).reduce((s, r) => s + Number(r.cnt), 0);
    const thisMonthCnt = Number(thisMonth.cnt);
    const lastMonthCnt = Number(lastMonth.cnt);
    const changeRate = lastMonthCnt > 0 ? Math.round(((thisMonthCnt - lastMonthCnt) / lastMonthCnt) * 100) : 0;
    res.json({ total, completed, processing, waiting, unassigned: Number(unassigned.cnt), thisMonth: thisMonthCnt, lastMonth: lastMonthCnt, changeRate, officers: officerStats });
  } catch (err) {
    res.status(500).json({ message: '통계 조회 실패', error: err.message });
  }
};

module.exports = {
  getSentWorkNotifications, getReceivedWorkNotifications, getWorkNotificationDetail,
  sendWorkNotification, updateWorkNotification, deleteWorkNotification,
  updateWorkStatus, getDeptOfficers, getDeptStats,
};
