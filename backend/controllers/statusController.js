const db = require('../config/db');
const { createNotification } = require('./notificationController');

const transitions = {
  'SUBMITTED': ['ASSIGNED'],
  'ASSIGNED': ['PROCESSING'],
  'PROCESSING': ['COMPLETED', 'REJECTED'],
  'COMPLETED': [],
  'REJECTED': []
};

// 상태 변경 및 알림 자동 생성
const updateStatus = async (req, res) => {
  const { id } = req.params;
  const { next_status, memo, assigned_to } = req.body;

  try {
    const [rows] = await db.query(
      'SELECT * FROM complaints WHERE id = ?', [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: '민원 없음' });
    }

    const complaint = rows[0];
    const currentStatus = complaint.status;

    if (!transitions[currentStatus].includes(next_status)) {
      return res.status(400).json({
        message: `${currentStatus} 에서 ${next_status} 로 전환 불가`,
        allowed: transitions[currentStatus]
      });
    }

    let finalAssignedTo = complaint.assigned_to;

    if (next_status === 'ASSIGNED') {
      finalAssignedTo = assigned_to || req.user.id;
      await db.query(
        'UPDATE complaints SET status = ?, assigned_to = ? WHERE id = ?',
        [next_status, finalAssignedTo, id]
      );
    } else {
      await db.query(
        'UPDATE complaints SET status = ? WHERE id = ?',
        [next_status, id]
      );
    }

    await db.query(
      `INSERT INTO process_history 
       (complaint_id, actor_id, previous_status, next_status, memo)
       VALUES (?, ?, ?, ?, ?)`,
      [id, req.user.id, currentStatus, next_status, memo || '']
    );

    // 알림 자동 생성
    if (next_status === 'ASSIGNED' && finalAssignedTo) {
      // 재배정인지 신규 배정인지 구분 (이전 담당자가 다른 사람이면 재배정)
      const isReassign = complaint.assigned_to && complaint.assigned_to !== finalAssignedTo;
      await createNotification({
        recipientId: finalAssignedTo,
        notiType: isReassign ? 'reassigned' : 'new_assigned',
        title: isReassign ? '민원이 재배정되었습니다.' : '새로운 민원이 배정되었습니다.',
        body: `${complaint.title} (CF-2026-${String(id).padStart(4, '0')})`,
        complaintId: id,
      });
    }

    res.json({
      message: '상태 변경 완료',
      previous_status: currentStatus,
      next_status
    });

  } catch (err) {
    res.status(500).json({ message: '상태 변경 실패', error: err.message });
  }
};

// 처리 이력 조회
const getHistory = async (req, res) => {
  const { id } = req.params;

  try {
    const [rows] = await db.query(
      `SELECT ph.*, u.username 
       FROM process_history ph
       LEFT JOIN users u ON ph.actor_id = u.id
       WHERE ph.complaint_id = ?
       ORDER BY ph.changed_at ASC`,
      [id]
    );

    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: '이력 조회 실패', error: err.message });
  }
};

module.exports = { updateStatus, getHistory };
