const db = require('../config/db');
const { getUserDeptId, normalizeIds } = require('../services/deptAccess');

const MAX_MEMBERS = 50;
const MAX_NAME = 100;
const MAX_MESSAGE = 2000;
const DEFAULT_PAGE = 50;
const MAX_PAGE = 100;

// 1:1 채팅방 식별 키 ('작은ID:큰ID')
const dmKey = (a, b) => `${Math.min(a, b)}:${Math.max(a, b)}`;

// 정수 쿼리값 변환 (잘못된 값이면 null)
const toId = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// 채팅 사용 가능 여부: 소속 부서가 있는 계정만 사용한다
const requireDept = async (req, res) => {
  const deptId = await getUserDeptId(req.user.id);
  if (!deptId) {
    res.status(400).json({ message: '소속 부서가 없어 팀 채팅을 사용할 수 없습니다.' });
    return null;
  }
  return deptId;
};

// 내가 참여 중인 채팅방만 반환 (아니면 응답을 보내고 null)
const requireMemberRoom = async (req, res, roomId, conn = db) => {
  const id = toId(roomId);
  if (!id) {
    res.status(400).json({ message: '잘못된 채팅방 번호입니다.' });
    return null;
  }
  const [rows] = await conn.query(
    `SELECT r.id, r.department_id, r.name, r.dm_key, m.last_read_message_id
     FROM chat_rooms r JOIN chat_room_members m ON m.room_id = r.id AND m.user_id = ?
     WHERE r.id = ?`,
    [req.user.id, id]
  );
  if (rows.length === 0) {
    res.status(403).json({ message: '참여 중인 채팅방이 아닙니다.' });
    return null;
  }
  return rows[0];
};

// 같은 부서의 담당자·관리자만 선택할 수 있다 (본인 제외, 개수까지 일치해야 통과)
const resolveDeptPeople = async (deptId, ids, conn = db) => {
  if (ids.length === 0) return [];
  const [rows] = await conn.query(
    `SELECT id, username, email, role, profile_image_url FROM users
     WHERE department_id = ? AND role IN ('OFFICER', 'ADMIN') AND id IN (?)`,
    [deptId, ids]
  );
  return rows;
};

// 채팅방 초대 알림을 기존 notifications 에 1건씩 저장한다
const insertInviteNotifications = async (conn, { recipientIds, title, body }) => {
  if (recipientIds.length === 0) return;
  const values = recipientIds.map((id) => [id, 'chat_invite', title.slice(0, 255), body.slice(0, 500)]);
  await conn.query('INSERT INTO notifications (recipient_id, noti_type, title, body) VALUES ?', [values]);
};

// 방 목록용 참여자 정보를 방별로 묶는다
const loadMembers = async (roomIds, conn = db) => {
  if (roomIds.length === 0) return new Map();
  const [rows] = await conn.query(
    `SELECT m.room_id, u.id, u.username, u.email, u.role, u.profile_image_url
     FROM chat_room_members m JOIN users u ON u.id = m.user_id
     WHERE m.room_id IN (?) ORDER BY m.id`,
    [roomIds]
  );
  const map = new Map();
  rows.forEach((r) => {
    if (!map.has(r.room_id)) map.set(r.room_id, []);
    map.get(r.room_id).push({ id: r.id, username: r.username, email: r.email, role: r.role, profile_image_url: r.profile_image_url });
  });
  return map;
};

// 내가 참여한 채팅방 목록 (참여자, 안 읽은 개수, 마지막 메시지 포함)
const listRooms = async (req, res) => {
  try {
    const me = req.user.id;
    const [rooms] = await db.query(
      `SELECT r.id, r.name, r.dm_key, r.created_at, r.last_message_at,
              (SELECT COUNT(*) FROM chat_room_members x WHERE x.room_id = r.id) AS member_count,
              (SELECT COUNT(*) FROM chat_messages cm
                 WHERE cm.room_id = r.id AND cm.id > m.last_read_message_id
                   AND (cm.sender_id IS NULL OR cm.sender_id <> ?)) AS unread_count,
              lm.id AS last_id, lm.content AS last_content, lm.created_at AS last_at, lm.sender_id AS last_sender_id
       FROM chat_room_members m
       JOIN chat_rooms r ON r.id = m.room_id
       LEFT JOIN chat_messages lm ON lm.id = (SELECT MAX(id) FROM chat_messages WHERE room_id = r.id)
       WHERE m.user_id = ?
       ORDER BY COALESCE(r.last_message_at, r.created_at) DESC, r.id DESC`,
      [me, me]
    );
    const members = await loadMembers(rooms.map((r) => r.id));
    res.json(rooms.map((r) => ({
      id: r.id,
      name: r.name,
      is_dm: !!r.dm_key,
      kind: r.member_count >= 3 ? 'channel' : 'dm',
      member_count: Number(r.member_count),
      unread_count: Number(r.unread_count),
      last_message_at: r.last_message_at,
      last_message: r.last_id ? { id: r.last_id, content: r.last_content, created_at: r.last_at, sender_id: r.last_sender_id } : null,
      members: members.get(r.id) || [],
    })));
  } catch (err) {
    res.status(500).json({ message: '채팅방 목록 조회 실패', error: err.message });
  }
};

// 선택할 수 있는 사람 목록: 같은 부서의 담당자·관리자 (본인과 현재 참여자는 제외, 이름·이메일 검색)
const listCandidates = async (req, res) => {
  try {
    const deptId = await requireDept(req, res);
    if (!deptId) return;
    let roomId = null;
    if (req.query.room_id) {
      const room = await requireMemberRoom(req, res, req.query.room_id);
      if (!room) return;
      roomId = room.id;
    }
    const keyword = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 50) : '';
    const params = [deptId, req.user.id];
    let sql = `SELECT u.id, u.username, u.email, u.role, u.profile_image_url FROM users u
               WHERE u.department_id = ? AND u.role IN ('OFFICER', 'ADMIN') AND u.id <> ?`;
    if (roomId) {
      sql += ' AND u.id NOT IN (SELECT user_id FROM chat_room_members WHERE room_id = ?)';
      params.push(roomId);
    }
    if (keyword) {
      const like = `%${keyword.replace(/[\\%_]/g, '\\$&')}%`;
      sql += ' AND (u.username LIKE ? OR u.email LIKE ?)';
      params.push(like, like);
    }
    sql += ` ORDER BY FIELD(u.role, 'ADMIN', 'OFFICER'), u.username, u.id LIMIT 200`;
    const [rows] = await db.query(sql, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: '대화 상대 조회 실패', error: err.message });
  }
};

// 새 채팅방 만들기: 1명이면 1:1 대화(중복 생성 안 됨), 2명 이상이면 이름이 있는 그룹 채팅방
const createRoom = async (req, res) => {
  const me = req.user.id;
  const ids = normalizeIds(req.body.member_ids);
  if (!ids) return res.status(400).json({ message: '대화 상대 정보가 올바르지 않습니다.' });
  const others = ids.filter((id) => id !== me);
  if (others.length === 0) return res.status(400).json({ message: '대화 상대를 1명 이상 선택해주세요.' });
  if (others.length + 1 > MAX_MEMBERS) return res.status(400).json({ message: `채팅방은 최대 ${MAX_MEMBERS}명까지 만들 수 있습니다.` });
  const isDm = others.length === 1;
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (!isDm && !name) return res.status(400).json({ message: '채팅방 이름을 입력해주세요.' });
  if (name.length > MAX_NAME) return res.status(400).json({ message: `채팅방 이름은 ${MAX_NAME}자 이내로 입력해주세요.` });

  let conn;
  try {
    const deptId = await requireDept(req, res);
    if (!deptId) return;
    const people = await resolveDeptPeople(deptId, others);
    if (people.length !== others.length) return res.status(403).json({ message: '같은 부서의 구성원만 채팅방에 추가할 수 있습니다.' });
    const [[meRow]] = await db.query('SELECT username FROM users WHERE id = ?', [me]);

    // 이미 같은 상대와의 1:1 방이 있으면 새로 만들지 않고 그 방을 연다 (나갔던 경우 다시 참여)
    const openExistingDm = async (key) => {
      const [[existing]] = await db.query('SELECT id FROM chat_rooms WHERE dm_key = ?', [key]);
      if (!existing) return null;
      await db.query('INSERT IGNORE INTO chat_room_members (room_id, user_id, added_by) VALUES ?', [[[existing.id, me, me], [existing.id, others[0], me]]]);
      return existing.id;
    };
    if (isDm) {
      const existingId = await openExistingDm(dmKey(me, others[0]));
      if (existingId) return res.json({ message: '기존 1:1 대화를 열었습니다.', data: { room_id: existingId, existing: true } });
    }

    conn = await db.getConnection();
    await conn.beginTransaction();
    const [created] = await conn.query(
      'INSERT INTO chat_rooms (department_id, name, dm_key, created_by) VALUES (?, ?, ?, ?)',
      [deptId, isDm ? null : name, isDm ? dmKey(me, others[0]) : null, me]
    );
    const roomId = created.insertId;
    await conn.query('INSERT INTO chat_room_members (room_id, user_id, added_by) VALUES ?', [[[roomId, me, me], ...others.map((id) => [roomId, id, me])]]);
    await insertInviteNotifications(conn, {
      recipientIds: others,
      title: isDm ? `[채팅] ${meRow.username} 님이 1:1 대화를 시작했습니다` : `[채팅 초대] ${name}`,
      body: isDm ? '팀 채팅에서 확인해주세요.' : `${meRow.username} 님이 채팅방에 초대했습니다.`,
    });
    await conn.commit();
    res.status(201).json({ message: '채팅방이 만들어졌습니다.', data: { room_id: roomId, existing: false } });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    if (isDm && (err.code === 'ER_DUP_ENTRY' || err.code === 'ER_LOCK_DEADLOCK')) {
      // 동시에 같은 1:1 방이 만들어진 경우: 이미 만들어진 방을 연다
      const [[existing]] = await db.query('SELECT id FROM chat_rooms WHERE dm_key = ?', [dmKey(me, others[0])]);
      if (existing) {
        await db.query('INSERT IGNORE INTO chat_room_members (room_id, user_id, added_by) VALUES ?', [[[existing.id, me, me], [existing.id, others[0], me]]]);
        return res.json({ message: '기존 1:1 대화를 열었습니다.', data: { room_id: existing.id, existing: true } });
      }
    }
    res.status(500).json({ message: '채팅방 생성 실패', error: err.message });
  } finally {
    if (conn) conn.release();
  }
};

// 채팅방에 사람 추가: 그룹 방에는 바로 추가, 1:1 방이면 기존 대화는 두고 새 그룹 채팅방을 만든다
const addMembers = async (req, res) => {
  const me = req.user.id;
  const ids = normalizeIds(req.body.user_ids);
  if (!ids || ids.length === 0) return res.status(400).json({ message: '추가할 사람을 선택해주세요.' });
  let conn;
  try {
    const deptId = await requireDept(req, res);
    if (!deptId) return;
    const room = await requireMemberRoom(req, res, req.params.id);
    if (!room) return;
    if (room.department_id !== deptId) return res.status(403).json({ message: '다른 부서의 채팅방입니다.' });

    const [current] = await db.query('SELECT user_id FROM chat_room_members WHERE room_id = ?', [room.id]);
    const currentIds = current.map((m) => m.user_id);
    if (ids.some((id) => id === me || currentIds.includes(id))) {
      return res.status(400).json({ message: '본인이나 이미 참여 중인 사람은 추가할 수 없습니다.' });
    }
    const people = await resolveDeptPeople(deptId, ids);
    if (people.length !== ids.length) return res.status(403).json({ message: '같은 부서의 구성원만 채팅방에 추가할 수 있습니다.' });
    if (currentIds.length + ids.length > MAX_MEMBERS) return res.status(400).json({ message: `채팅방은 최대 ${MAX_MEMBERS}명까지 참여할 수 있습니다.` });
    const [[meRow]] = await db.query('SELECT username FROM users WHERE id = ?', [me]);

    conn = await db.getConnection();
    await conn.beginTransaction();

    if (room.dm_key) {
      const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      if (!name) { await conn.rollback(); return res.status(400).json({ message: '새 그룹 채팅방의 이름을 입력해주세요.' }); }
      if (name.length > MAX_NAME) { await conn.rollback(); return res.status(400).json({ message: `채팅방 이름은 ${MAX_NAME}자 이내로 입력해주세요.` }); }
      const [created] = await conn.query('INSERT INTO chat_rooms (department_id, name, dm_key, created_by) VALUES (?, ?, NULL, ?)', [deptId, name, me]);
      const newId = created.insertId;
      const groupMemberIds = [...currentIds, ...ids];
      await conn.query('INSERT INTO chat_room_members (room_id, user_id, added_by) VALUES ?', [groupMemberIds.map((id) => [newId, id, me])]);
      await insertInviteNotifications(conn, {
        recipientIds: groupMemberIds.filter((id) => id !== me),
        title: `[채팅 초대] ${name}`,
        body: `${meRow.username} 님이 채팅방에 초대했습니다.`,
      });
      await conn.commit();
      return res.status(201).json({ message: '새 그룹 채팅방이 만들어졌습니다. 기존 1:1 대화는 그대로 유지됩니다.', data: { room_id: newId, new_group: true } });
    }

    await conn.query('INSERT INTO chat_room_members (room_id, user_id, added_by) VALUES ?', [ids.map((id) => [room.id, id, me])]);
    await insertInviteNotifications(conn, {
      recipientIds: ids,
      title: `[채팅 초대] ${room.name || '채팅방'}`,
      body: `${meRow.username} 님이 채팅방에 초대했습니다.`,
    });
    await conn.commit();
    res.status(201).json({ message: '채팅방에 추가했습니다.', data: { room_id: room.id, new_group: false, added: ids.length } });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    res.status(500).json({ message: '채팅방 추가 실패', error: err.message });
  } finally {
    if (conn) conn.release();
  }
};

// 메시지 조회: 최근 N개(기본), after_id 이후 새 메시지, before_id 이전 대화 (참여자만)
const getMessages = async (req, res) => {
  try {
    const room = await requireMemberRoom(req, res, req.params.id);
    if (!room) return;
    const after = req.query.after_id !== undefined ? toId(req.query.after_id) ?? 0 : null;
    const before = req.query.before_id !== undefined ? toId(req.query.before_id) : null;
    const limit = Math.min(toId(req.query.limit) || DEFAULT_PAGE, MAX_PAGE);
    const select = `SELECT cm.id, cm.room_id, cm.sender_id, cm.content, cm.created_at,
                           u.username AS sender_name, u.role AS sender_role, u.profile_image_url AS sender_photo
                    FROM chat_messages cm LEFT JOIN users u ON u.id = cm.sender_id`;
    if (after !== null) {
      const [rows] = await db.query(`${select} WHERE cm.room_id = ? AND cm.id > ? ORDER BY cm.id ASC LIMIT 200`, [room.id, after]);
      return res.json({ messages: rows, has_more: false });
    }
    const params = [room.id];
    let where = 'WHERE cm.room_id = ?';
    if (before) { where += ' AND cm.id < ?'; params.push(before); }
    const [rows] = await db.query(`${select} ${where} ORDER BY cm.id DESC LIMIT ?`, [...params, limit + 1]);
    const hasMore = rows.length > limit;
    res.json({ messages: rows.slice(0, limit).reverse(), has_more: hasMore });
  } catch (err) {
    res.status(500).json({ message: '메시지 조회 실패', error: err.message });
  }
};

// 메시지 전송 (참여자만, DB 에 저장)
const sendMessage = async (req, res) => {
  const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
  if (!content) return res.status(400).json({ message: '메시지를 입력해주세요.' });
  if (content.length > MAX_MESSAGE) return res.status(400).json({ message: `메시지는 ${MAX_MESSAGE}자 이내로 입력해주세요.` });
  let conn;
  try {
    const room = await requireMemberRoom(req, res, req.params.id);
    if (!room) return;
    conn = await db.getConnection();
    await conn.beginTransaction();
    const [result] = await conn.query('INSERT INTO chat_messages (room_id, sender_id, content) VALUES (?, ?, ?)', [room.id, req.user.id, content]);
    await conn.query('UPDATE chat_rooms SET last_message_at = CURRENT_TIMESTAMP WHERE id = ?', [room.id]);
    await conn.query(
      'UPDATE chat_room_members SET last_read_message_id = GREATEST(last_read_message_id, ?) WHERE room_id = ? AND user_id = ?',
      [result.insertId, room.id, req.user.id]
    );
    const [[message]] = await conn.query(
      `SELECT cm.id, cm.room_id, cm.sender_id, cm.content, cm.created_at,
              u.username AS sender_name, u.role AS sender_role, u.profile_image_url AS sender_photo
       FROM chat_messages cm LEFT JOIN users u ON u.id = cm.sender_id WHERE cm.id = ?`,
      [result.insertId]
    );
    await conn.commit();
    res.status(201).json({ message: '전송 완료', data: message });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    res.status(500).json({ message: '메시지 전송 실패', error: err.message });
  } finally {
    if (conn) conn.release();
  }
};

// 읽음 처리: 내 마지막으로 읽은 메시지 번호를 올린다 (줄어들지 않음)
const markRead = async (req, res) => {
  try {
    const room = await requireMemberRoom(req, res, req.params.id);
    if (!room) return;
    const upTo = toId(req.body.message_id);
    const [[last]] = await db.query('SELECT COALESCE(MAX(id), 0) AS max_id FROM chat_messages WHERE room_id = ?', [room.id]);
    const target = upTo ? Math.min(upTo, last.max_id) : last.max_id;
    await db.query(
      'UPDATE chat_room_members SET last_read_message_id = GREATEST(last_read_message_id, ?) WHERE room_id = ? AND user_id = ?',
      [target, room.id, req.user.id]
    );
    res.json({ message: '읽음 처리 완료', data: { last_read_message_id: target } });
  } catch (err) {
    res.status(500).json({ message: '읽음 처리 실패', error: err.message });
  }
};

// 그룹 채팅방 이름 변경 (1:1 방은 변경 불가)
const renameRoom = async (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (!name) return res.status(400).json({ message: '채팅방 이름을 입력해주세요.' });
  if (name.length > MAX_NAME) return res.status(400).json({ message: `채팅방 이름은 ${MAX_NAME}자 이내로 입력해주세요.` });
  try {
    const room = await requireMemberRoom(req, res, req.params.id);
    if (!room) return;
    if (room.dm_key) return res.status(400).json({ message: '1:1 대화방의 이름은 변경할 수 없습니다.' });
    await db.query('UPDATE chat_rooms SET name = ? WHERE id = ?', [name, room.id]);
    res.json({ message: '채팅방 이름이 변경되었습니다.', data: { id: room.id, name } });
  } catch (err) {
    res.status(500).json({ message: '채팅방 이름 변경 실패', error: err.message });
  }
};

// 채팅방 나가기: 마지막 사람이 나가면 방과 대화 내역을 함께 삭제한다
const leaveRoom = async (req, res) => {
  let conn;
  try {
    const room = await requireMemberRoom(req, res, req.params.id);
    if (!room) return;
    conn = await db.getConnection();
    await conn.beginTransaction();
    await conn.query('DELETE FROM chat_room_members WHERE room_id = ? AND user_id = ?', [room.id, req.user.id]);
    const [[left]] = await conn.query('SELECT COUNT(*) AS n FROM chat_room_members WHERE room_id = ?', [room.id]);
    let roomDeleted = false;
    if (Number(left.n) === 0) {
      await conn.query('DELETE FROM chat_rooms WHERE id = ?', [room.id]);
      roomDeleted = true;
    }
    await conn.commit();
    res.json({ message: '채팅방에서 나갔습니다.', data: { room_deleted: roomDeleted } });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    res.status(500).json({ message: '채팅방 나가기 실패', error: err.message });
  } finally {
    if (conn) conn.release();
  }
};

module.exports = { listRooms, listCandidates, createRoom, addMembers, getMessages, sendMessage, markRead, renameRoom, leaveRoom };
