const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const checkRole = require('../middlewares/checkRole');
const {
  getSentWorkNotifications, getReceivedWorkNotifications, getWorkNotificationDetail,
  sendWorkNotification, updateWorkNotification, deleteWorkNotification,
  updateWorkStatus, getDeptOfficers, getDeptStats,
} = require('../controllers/workNotificationController');

router.get('/dept-stats', auth, checkRole(['ADMIN']), getDeptStats);
router.get('/dept-officers', auth, checkRole(['ADMIN']), getDeptOfficers);
router.get('/sent', auth, checkRole(['ADMIN']), getSentWorkNotifications);
router.get('/received', auth, checkRole(['OFFICER']), getReceivedWorkNotifications);
router.get('/:id', auth, checkRole(['ADMIN', 'OFFICER']), getWorkNotificationDetail);
router.post('/', auth, checkRole(['ADMIN']), sendWorkNotification);
router.patch('/:id/status', auth, checkRole(['OFFICER']), updateWorkStatus);
router.patch('/:id', auth, checkRole(['ADMIN']), updateWorkNotification);
router.delete('/:id', auth, checkRole(['ADMIN']), deleteWorkNotification);

module.exports = router;
