-- ================================================================
-- CivicFlow 팀 채팅 마이그레이션
-- 신규 테이블 3개: chat_rooms, chat_room_members, chat_messages
-- 기존 테이블·데이터는 변경·삭제하지 않는다 (ALTER/DROP/DELETE 없음)
-- 전제: users.id 는 BIGINT, users.department_id 는 INT
-- 실행 전 백업 권장: node backend/scripts/dbBackup.js
-- ================================================================

-- [1단계] 채팅방 (부서 단위로 구분)
--   dm_key: 1:1 채팅방 전용 '작은ID:큰ID' (같은 상대와 1:1 방이 중복 생성되지 않도록 UNIQUE)
--           그룹 채팅방은 NULL (MySQL UNIQUE 는 NULL 을 여러 개 허용)
CREATE TABLE IF NOT EXISTS chat_rooms (
  id              BIGINT       NOT NULL AUTO_INCREMENT,
  department_id   INT          NOT NULL,
  name            VARCHAR(100) NULL,
  dm_key          VARCHAR(41)  NULL,
  created_by      BIGINT       NULL,
  created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_message_at TIMESTAMP    NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_chat_dm_key (dm_key),
  KEY idx_chat_room_dept (department_id),
  CONSTRAINT fk_chat_room_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- [2단계] 채팅방 참여자 (방 1개 x 사람 1명 = 1행, 같은 사람 중복 참여 불가)
--   last_read_message_id: 안 읽은 메시지 개수 계산용
CREATE TABLE IF NOT EXISTS chat_room_members (
  id                   BIGINT    NOT NULL AUTO_INCREMENT,
  room_id              BIGINT    NOT NULL,
  user_id              BIGINT    NOT NULL,
  added_by             BIGINT    NULL,
  joined_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_read_message_id BIGINT    NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_chat_member (room_id, user_id),
  KEY idx_chat_member_user (user_id),
  CONSTRAINT fk_chat_member_room  FOREIGN KEY (room_id)  REFERENCES chat_rooms (id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_member_user  FOREIGN KEY (user_id)  REFERENCES users (id)      ON DELETE CASCADE,
  CONSTRAINT fk_chat_member_adder FOREIGN KEY (added_by) REFERENCES users (id)      ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- [3단계] 채팅 메시지 (대화 내역 저장, 사용자가 삭제돼도 메시지는 남음)
CREATE TABLE IF NOT EXISTS chat_messages (
  id         BIGINT       NOT NULL AUTO_INCREMENT,
  room_id    BIGINT       NOT NULL,
  sender_id  BIGINT       NULL,
  content    TEXT         NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_chat_msg_room (room_id, id),
  CONSTRAINT fk_chat_msg_room   FOREIGN KEY (room_id)   REFERENCES chat_rooms (id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_msg_sender FOREIGN KEY (sender_id) REFERENCES users (id)      ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ================================================================
-- 실행 후 확인 (읽기 전용)
--   SHOW TABLES LIKE 'chat_%';
--   SHOW CREATE TABLE chat_rooms;
--   SHOW CREATE TABLE chat_room_members;
--   SHOW CREATE TABLE chat_messages;
-- 되돌리기(필요할 때만, 3단계 -> 2단계 -> 1단계 순서, 채팅 데이터가 삭제됨)
--   DROP TABLE chat_messages; DROP TABLE chat_room_members; DROP TABLE chat_rooms;
-- ================================================================
