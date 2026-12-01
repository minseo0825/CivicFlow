const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const checkRole = require('../middlewares/checkRole');
const {
  getMyNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
} = require('../controllers/notificationController');

// 내 알림 목록 (담당자/관리자)
router.get('/', auth, checkRole(['OFFICER', 'ADMIN']), getMyNotifications);

// 읽지 않은 알림 개수
router.get('/unread-count', auth, checkRole(['OFFICER', 'ADMIN']), getUnreadCount);

// 단일 읽음 처리
router.patch('/:id/read', auth, checkRole(['OFFICER', 'ADMIN']), markAsRead);

// 전체 읽음 처리
router.patch('/read-all', auth, checkRole(['OFFICER', 'ADMIN']), markAllAsRead);

module.exports = router;
