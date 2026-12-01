const db = require('../config/db');
const { cloudinary } = require('../middlewares/upload');

// Cloudinary 파일 삭제 (실패해도 흐름을 막지 않는다)
const destroyImage = async (publicId) => {
  if (!publicId) return;
  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (err) {
    console.error('프로필 사진 삭제 실패:', err.message);
  }
};

// 내 프로필 조회
const getMyProfile = async (req, res) => {
  try {
    const [[row]] = await db.query(
      `SELECT u.id, u.username, u.email, u.role, u.department_id, d.dept_name, u.profile_image_url
       FROM users u LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.id = ?`,
      [req.user.id]
    );
    if (!row) return res.status(404).json({ message: '계정을 찾을 수 없습니다.' });
    res.json(row);
  } catch (err) {
    res.status(500).json({ message: '프로필 조회 실패', error: err.message });
  }
};

// 내 프로필 사진 등록·변경 (본인 계정만, 이전 사진은 삭제)
const saveProfileImage = async (req, res) => {
  if (!req.file) return res.status(400).json({ message: '업로드할 이미지를 선택해주세요.' });
  const url = req.file.path;
  const publicId = req.file.filename;
  try {
    const [[before]] = await db.query('SELECT profile_image_public_id FROM users WHERE id = ?', [req.user.id]);
    await db.query(
      'UPDATE users SET profile_image_url = ?, profile_image_public_id = ? WHERE id = ?',
      [url, publicId, req.user.id]
    );
    await destroyImage(before?.profile_image_public_id);
    res.json({ message: '프로필 사진이 등록되었습니다.', data: { profile_image_url: url } });
  } catch (err) {
    await destroyImage(publicId);
    res.status(500).json({ message: '프로필 사진 저장 실패', error: err.message });
  }
};

// 내 프로필 사진 삭제
const deleteProfileImage = async (req, res) => {
  try {
    const [[before]] = await db.query('SELECT profile_image_public_id FROM users WHERE id = ?', [req.user.id]);
    await db.query(
      'UPDATE users SET profile_image_url = NULL, profile_image_public_id = NULL WHERE id = ?',
      [req.user.id]
    );
    await destroyImage(before?.profile_image_public_id);
    res.json({ message: '프로필 사진이 삭제되었습니다.', data: { profile_image_url: null } });
  } catch (err) {
    res.status(500).json({ message: '프로필 사진 삭제 실패', error: err.message });
  }
};

module.exports = { getMyProfile, saveProfileImage, deleteProfileImage };
