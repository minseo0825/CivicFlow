const db = require('../config/db');

// 내 알림 목록 조회 (최신순, 최대 50건)
const getMyNotifications = async (req, res) => {
  const recipientId = req.user.id;
  try {
    const [rows] = await db.query(
      `SELECT id, noti_type, title, body, complaint_id, notice_id, is_read, created_at
       FROM notifications
       WHERE recipient_id = ?
       ORDER BY created_at DESC
       LIMIT 50`,
      [recipientId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: '알림 조회 실패', error: err.message });
  }
};

// 읽지 않은 알림 개수
const getUnreadCount = async (req, res) => {
  const recipientId = req.user.id;
  try {
    const [[row]] = await db.query(
      'SELECT COUNT(*) AS cnt FROM notifications WHERE recipient_id = ? AND is_read = 0',
      [recipientId]
    );
    res.json({ count: row.cnt });
  } catch (err) {
    res.status(500).json({ message: '알림 개수 조회 실패', error: err.message });
  }
};

// 단일 알림 읽음 처리
const markAsRead = async (req, res) => {
  const { id } = req.params;
  const recipientId = req.user.id;
  try {
    const [result] = await db.query(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_id = ?',
      [id, recipientId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: '알림 없음' });
    }
    res.json({ message: '읽음 처리 완료' });
  } catch (err) {
    res.status(500).json({ message: '읽음 처리 실패', error: err.message });
  }
};

// 전체 알림 읽음 처리
const markAllAsRead = async (req, res) => {
  const recipientId = req.user.id;
  try {
    await db.query(
      'UPDATE notifications SET is_read = 1 WHERE recipient_id = ? AND is_read = 0',
      [recipientId]
    );
    res.json({ message: '전체 읽음 처리 완료' });
  } catch (err) {
    res.status(500).json({ message: '전체 읽음 처리 실패', error: err.message });
  }
};

// 내부 유틸: 알림 생성 (다른 컨트롤러에서 호출)
const createNotification = async ({ recipientId, notiType, title, body, complaintId = null, noticeId = null }) => {
  try {
    await db.query(
      `INSERT INTO notifications (recipient_id, noti_type, title, body, complaint_id, notice_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [recipientId, notiType, title, body, complaintId, noticeId]
    );
  } catch (err) {
    console.error('알림 생성 실패:', err.message);
  }
};

module.exports = {
  getMyNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  createNotification,
};
