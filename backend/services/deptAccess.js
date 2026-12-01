const db = require('../config/db');

// 계정의 소속 부서 ID 조회 (없으면 null)
const getUserDeptId = async (userId, conn = db) => {
  const [[row]] = await conn.query('SELECT department_id FROM users WHERE id = ?', [userId]);
  return row?.department_id ?? null;
};

// 같은 부서의 민원 담당자 조회 (ids 를 주면 그중 해당 부서 담당자만 반환)
const getDeptOfficers = async (deptId, ids, conn = db) => {
  if (ids) {
    if (ids.length === 0) return [];
    const [rows] = await conn.query(
      `SELECT id, username, email FROM users WHERE role = 'OFFICER' AND department_id = ? AND id IN (?) ORDER BY id`,
      [deptId, ids]
    );
    return rows;
  }
  const [rows] = await conn.query(
    `SELECT id, username, email FROM users WHERE role = 'OFFICER' AND department_id = ? ORDER BY id`,
    [deptId]
  );
  return rows;
};

// 요청에서 받은 ID 목록을 중복 없는 양의 정수 배열로 정리 (잘못된 값이 있으면 null)
const normalizeIds = (value) => {
  if (!Array.isArray(value)) return null;
  const ids = [...new Set(value.map(Number))];
  return ids.every((id) => Number.isInteger(id) && id > 0) ? ids : null;
};

module.exports = { getUserDeptId, getDeptOfficers, normalizeIds };
