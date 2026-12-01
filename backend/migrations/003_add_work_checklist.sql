-- ================================================================
-- CivicFlow 업무 체크리스트·업무 메모 마이그레이션
-- 테이블: work_checklist_items, work_daily_memos
-- 신규 테이블만 생성하며 기존 테이블·데이터는 변경하지 않는다 (ALTER/DROP/DELETE 없음)
-- 전제: users.id 는 BIGINT
-- ================================================================

-- 업무 체크리스트 (계정별·날짜별 할 일 1건 = 1행)
CREATE TABLE IF NOT EXISTS work_checklist_items (
  id           BIGINT       NOT NULL AUTO_INCREMENT,
  user_id      BIGINT       NOT NULL,
  task_date    DATE         NOT NULL,
  title        VARCHAR(255) NOT NULL,
  is_done      TINYINT(1)   NOT NULL DEFAULT 0,
  completed_at TIMESTAMP    NULL DEFAULT NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_checklist_user_date (user_id, task_date),
  CONSTRAINT fk_checklist_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 날짜별 업무 메모 (계정·날짜당 1건)
CREATE TABLE IF NOT EXISTS work_daily_memos (
  id         BIGINT    NOT NULL AUTO_INCREMENT,
  user_id    BIGINT    NOT NULL,
  memo_date  DATE      NOT NULL,
  content    TEXT      NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_memo_user_date (user_id, memo_date),
  CONSTRAINT fk_memo_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ================================================================
-- 실행 전 확인용 조회 (읽기 전용, 선택 실행)
--   SHOW TABLES LIKE 'work_checklist_items';
--   SHOW TABLES LIKE 'work_daily_memos';
--   SHOW COLUMNS FROM users LIKE 'id';
-- 실행 후 확인
--   SHOW CREATE TABLE work_checklist_items;
--   SHOW CREATE TABLE work_daily_memos;
-- ================================================================
