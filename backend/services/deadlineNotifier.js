const db = require('../config/db');
const { createNotification } = require('../controllers/notificationController');

// 처리 기한 임박 알림 생성 (매일 09:00 실행 권장)
// 기한 임박 기준: 접수 후 7일 이내 처리 예상, D-2 이하인 민원
const sendDeadlineNotifications = async () => {
  try {
    // ASSIGNED 또는 PROCESSING 상태이며 접수일 기준 5일 이상 경과한 민원 조회
    const [rows] = await db.query(
      `SELECT c.id, c.title, c.assigned_to, c.created_at,
              DATEDIFF(NOW(), c.created_at) AS days_elapsed
       FROM complaints c
       WHERE c.status IN ('ASSIGNED', 'PROCESSING')
         AND c.assigned_to IS NOT NULL
         AND DATEDIFF(NOW(), c.created_at) >= 5`
    );

    for (const c of rows) {
      const daysLeft = 7 - c.days_elapsed;
      const complaintCode = `CF-2026-${String(c.id).padStart(4, '0')}`;

      // 이미 같은 민원에 대한 오늘 기한 임박 알림이 있으면 중복 발송 안 함
      const [[existing]] = await db.query(
        `SELECT id FROM notifications
         WHERE recipient_id = ? AND noti_type = 'deadline' AND complaint_id = ?
           AND DATE(created_at) = CURDATE()`,
        [c.assigned_to, c.id]
      );

      if (!existing) {
        await createNotification({
          recipientId: c.assigned_to,
          notiType: 'deadline',
          title: '민원 처리 기한이 임박했습니다.',
          body: `${c.title} (${complaintCode}) — 처리 기한까지 ${daysLeft <= 0 ? '오늘 마감' : `${daysLeft}일 남음`}`,
          complaintId: c.id,
        });
      }
    }

    console.log(`[DeadlineNotifier] ${rows.length}건 검토 완료`);
  } catch (err) {
    console.error('[DeadlineNotifier] 오류:', err.message);
  }
};

module.exports = { sendDeadlineNotifications };
