const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const checkRole = require('../middlewares/checkRole');
const { uploadProfileImage } = require('../middlewares/profileUpload');
const { getMyProfile, saveProfileImage, deleteProfileImage } = require('../controllers/profileController');

const roles = checkRole(['OFFICER', 'ADMIN']);

// 모든 요청은 로그인한 본인 계정(req.user.id)에만 적용된다
router.get('/', auth, roles, getMyProfile);
router.post('/image', auth, roles, uploadProfileImage, saveProfileImage);
router.delete('/image', auth, roles, deleteProfileImage);

module.exports = router;
