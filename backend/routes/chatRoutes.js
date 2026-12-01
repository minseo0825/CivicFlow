const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const checkRole = require('../middlewares/checkRole');
const {
  listRooms, listCandidates, createRoom, addMembers, getMessages, sendMessage, markRead, renameRoom, leaveRoom,
} = require('../controllers/chatController');

const roles = checkRole(['OFFICER', 'ADMIN']);

// 팀 채팅: 같은 부서의 담당자·관리자만 사용하고, 채팅방·메시지는 참여자만 접근한다
router.get('/candidates', auth, roles, listCandidates);
router.get('/rooms', auth, roles, listRooms);
router.post('/rooms', auth, roles, createRoom);
router.patch('/rooms/:id', auth, roles, renameRoom);
router.post('/rooms/:id/members', auth, roles, addMembers);
router.delete('/rooms/:id/members/me', auth, roles, leaveRoom);
router.get('/rooms/:id/messages', auth, roles, getMessages);
router.post('/rooms/:id/messages', auth, roles, sendMessage);
router.post('/rooms/:id/read', auth, roles, markRead);

module.exports = router;
