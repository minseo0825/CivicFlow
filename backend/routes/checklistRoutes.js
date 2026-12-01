const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const checkRole = require('../middlewares/checkRole');
const {
  getChecklist, createChecklistItem, updateChecklistItem, deleteChecklistItem,
  getDailyMemo, saveDailyMemo,
} = require('../controllers/checklistController');

const roles = checkRole(['OFFICER', 'ADMIN']);

// 날짜별 업무 메모 (/:id 보다 먼저 선언)
router.get('/memo', auth, roles, getDailyMemo);
router.put('/memo', auth, roles, saveDailyMemo);

// 업무 체크리스트
router.get('/', auth, roles, getChecklist);
router.post('/', auth, roles, createChecklistItem);
router.patch('/:id', auth, roles, updateChecklistItem);
router.delete('/:id', auth, roles, deleteChecklistItem);

module.exports = router;
