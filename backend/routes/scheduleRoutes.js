const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const checkRole = require('../middlewares/checkRole');
const {
  getSchedules,
  createSchedule,
  updateSchedule,
  deleteSchedule,
} = require('../controllers/scheduleController');

// 담당자 일정 조회 (?year=&month=)
router.get('/', auth, checkRole(['OFFICER', 'ADMIN']), getSchedules);

// 일정 추가
router.post('/', auth, checkRole(['OFFICER', 'ADMIN']), createSchedule);

// 일정 수정
router.patch('/:id', auth, checkRole(['OFFICER', 'ADMIN']), updateSchedule);

// 일정 삭제
router.delete('/:id', auth, checkRole(['OFFICER', 'ADMIN']), deleteSchedule);

module.exports = router;
