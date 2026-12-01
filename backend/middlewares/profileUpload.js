const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const { cloudinary } = require('./upload');

const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];

// 프로필 사진은 민원 사진(civicflow 폴더)과 분리된 전용 폴더에 저장
const storage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: 'civicflow/profiles',
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
    transformation: [{ width: 512, height: 512, crop: 'fill', gravity: 'auto' }],
  },
});

const upload = multer({
  storage,
  // 제한값에 정확히 도달한 파일도 잘린 것으로 처리되므로 +1 로 두어 5MB 이하를 허용한다
  limits: { fileSize: MAX_SIZE + 1, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME.includes(file.mimetype)) return cb(new Error('INVALID_TYPE'));
    cb(null, true);
  },
});

// 프로필 사진 업로드 미들웨어 (형식·용량 오류는 JSON 으로 응답)
const uploadProfileImage = (req, res, next) => {
  upload.single('image')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ message: '프로필 사진은 5MB 이하만 등록할 수 있습니다.' });
    if (err.message === 'INVALID_TYPE') return res.status(400).json({ message: 'JPG, PNG, WEBP 이미지만 등록할 수 있습니다.' });
    res.status(500).json({ message: '이미지 업로드에 실패했습니다.', error: err.message });
  });
};

module.exports = { uploadProfileImage, MAX_SIZE, ALLOWED_MIME };
