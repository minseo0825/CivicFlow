const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const checkRole = require('../middlewares/checkRole');
const { getWorkStatus, saveWorkStatus, clearWorkStatus } = require('../controllers/workStatusController');

// 부서 관리자만 소속 부서 담당자의 근무 상태를 조회·등록·삭제한다
router.get('/', auth, checkRole(['ADMIN']), getWorkStatus);
router.put('/', auth, checkRole(['ADMIN']), saveWorkStatus);
router.delete('/', auth, checkRole(['ADMIN']), clearWorkStatus);

module.exports = router;
