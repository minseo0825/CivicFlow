const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const checkRole = require('../middlewares/checkRole');
const {
  getStatsByCategory,
  getStatsByStatus,
  getStatsByPeriod,
  getStatsByDepartment,
  getSummary
} = require('../controllers/statsController');
const { getDeptOverview, getDeptOfficerDetail, exportDeptStats, analyzeDeptStats } = require('../controllers/deptStatsController');

// 부서 통계·분석 (부서 관리자만, 소속 부서 데이터만 조회)
router.get('/dept/overview', auth, checkRole(['ADMIN']), getDeptOverview);
router.get('/dept/officers/:id', auth, checkRole(['ADMIN']), getDeptOfficerDetail);
router.get('/dept/export', auth, checkRole(['ADMIN']), exportDeptStats);
router.post('/dept/ai-analysis', auth, checkRole(['ADMIN']), analyzeDeptStats);

// 통계 (관리자만)
router.get('/category', auth, checkRole(['ADMIN']), getStatsByCategory);
router.get('/status', auth, checkRole(['ADMIN']), getStatsByStatus);
router.get('/period', auth, checkRole(['ADMIN']), getStatsByPeriod);
router.get('/department', auth, checkRole(['ADMIN']), getStatsByDepartment);
router.get('/summary', auth, checkRole(['ADMIN']), getSummary);

module.exports = router;