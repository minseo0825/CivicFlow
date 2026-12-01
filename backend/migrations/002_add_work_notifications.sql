-- ================================================================
-- CivicFlow 업무 알림 기능 마이그레이션
-- 테이블: work_notifications, work_notification_recipients
-- 신규 테이블만 생성하며 기존 테이블·데이터는 변경하지 않는다 (ALTER/DROP/DELETE 없음)
-- 전제: users.id, complaints.id 는 BIGINT (001 마이그레이션과 동일)
-- ================================================================

-- 업무 알림 (부서 관리자가 작성한 업무 지시 1건 = 1행)
CREATE TABLE IF NOT EXISTS work_notifications (
  id            BIGINT       NOT NULL AUTO_INCREMENT,
  sender_id     BIGINT       NOT NULL,
  department_id BIGINT       NULL,
  title         VARCHAR(255) NOT NULL,
  content       TEXT         NOT NULL,
  complaint_id  BIGINT       NULL,
  due_date      DATE         NULL,
  priority      VARCHAR(20)  NOT NULL DEFAULT 'normal',
  -- priority: 'normal'(일반), 'important'(중요), 'urgent'(긴급)
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_wn_sender_created (sender_id, created_at),
  KEY idx_wn_department (department_id),
  KEY idx_wn_complaint (complaint_id),
  CONSTRAINT fk_wn_sender FOREIGN KEY (sender_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_wn_complaint FOREIGN KEY (complaint_id) REFERENCES complaints (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 업무 알림 수신자 (알림 1건 x 담당자 1명 = 1행, 개별·복수·부서 전체 모두 이 테이블로 표현)
CREATE TABLE IF NOT EXISTS work_notification_recipients (
  id           BIGINT      NOT NULL AUTO_INCREMENT,
  work_noti_id BIGINT      NOT NULL,
  recipient_id BIGINT      NOT NULL,
  status       VARCHAR(20) NOT NULL DEFAULT 'unread',
  -- status: 'unread'(미확인) → 'read'(확인 완료) → 'in_progress'(업무 진행) → 'completed'(업무 완료)
  read_at      TIMESTAMP   NULL DEFAULT NULL,
  started_at   TIMESTAMP   NULL DEFAULT NULL,
  completed_at TIMESTAMP   NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wnr_noti_recipient (work_noti_id, recipient_id),
  KEY idx_wnr_recipient_status (recipient_id, status),
  CONSTRAINT fk_wnr_noti FOREIGN KEY (work_noti_id) REFERENCES work_notifications (id) ON DELETE CASCADE,
  CONSTRAINT fk_wnr_recipient FOREIGN KEY (recipient_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ================================================================
-- 실행 전 확인용 조회 (읽기 전용, 선택 실행)
-- 1) 이미 같은 이름의 테이블이 있는지 (있으면 위 CREATE는 건너뛰므로 구조를 직접 대조해야 함)
--    SHOW TABLES LIKE 'work_notification%';
--    SHOW CREATE TABLE work_notifications;
--    SHOW CREATE TABLE work_notification_recipients;
-- 2) FK 대상 컬럼 타입이 BIGINT 인지
--    SHOW COLUMNS FROM users LIKE 'id';
--    SHOW COLUMNS FROM complaints LIKE 'id';
-- ================================================================
