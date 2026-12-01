const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../config/db');

// 회원가입
const register = async (req, res) => {
  const { username, email, password, role, department_id } = req.body;

  try {
    const userRole = role || 'CITIZEN';
    const needsDepartment = userRole === 'OFFICER' || userRole === 'ADMIN';

    // 담당자·부서 관리자는 실제 존재하는 소속 부서가 필수
    if (needsDepartment) {
      if (!department_id) {
        return res.status(400).json({ message: '소속 부서를 선택해주세요.' });
      }
      const [depts] = await db.query('SELECT id FROM departments WHERE id = ?', [department_id]);
      if (depts.length === 0) {
        return res.status(400).json({ message: '존재하지 않는 부서입니다.' });
      }
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    await db.query(
      'INSERT INTO users (username, email, password, role, department_id) VALUES (?, ?, ?, ?, ?)',
      [username, email, hashedPassword, userRole, needsDepartment ? department_id : null]
    );

    res.status(201).json({ message: '회원가입 성공' });
  } catch (err) {
    res.status(500).json({ message: '회원가입 실패', error: err.message });
  }
};

// 로그인
const login = async (req, res) => {
  const { email, password } = req.body;

  try {
    const [rows] = await db.query(
      'SELECT * FROM users WHERE email = ?',
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({ message: '이메일 없음' });
    }

    const user = rows[0];
    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(401).json({ message: '비밀번호 틀림' });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      message: '로그인 성공',
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        department_id: user.department_id,
        profile_image_url: user.profile_image_url ?? null
      }
    });
  } catch (err) {
    res.status(500).json({ message: '로그인 실패', error: err.message });
  }
};

// 전체 유저 목록 조회 (관리자용)
const getUsers = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT u.id, u.username, u.email, u.role, u.department_id, d.dept_name, u.profile_image_url
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.id`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: '조회 실패', error: err.message });
  }
};

module.exports = { register, login, getUsers };