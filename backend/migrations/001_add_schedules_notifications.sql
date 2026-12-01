-- ================================================================
-- CivicFlow 대시보드 기능 추가 마이그레이션
-- 테이블: officer_schedules, notifications
-- ================================================================

-- 담당자 일정 테이블
CREATE TABLE IF NOT EXISTS officer_schedules (
  id          BIGINT       NOT NULL AUTO_INCREMENT,
  officer_id  BIGINT       NOT NULL,
  title       VARCHAR(255) NOT NULL,
  schedule_date DATE       NOT NULL,
  schedule_type VARCHAR(50) NOT NULL DEFAULT 'task',
  -- schedule_type: 'deadline'(마감), 'task'(처리예정), 'assigned'(신규배정), 'memo'(메모)
  complaint_id BIGINT      NULL,
  memo        TEXT         NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_officer_date (officer_id, schedule_date),
  CONSTRAINT fk_schedule_officer FOREIGN KEY (officer_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_schedule_complaint FOREIGN KEY (complaint_id) REFERENCES complaints (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 업무 알림 테이블
CREATE TABLE IF NOT EXISTS notifications (
  id           BIGINT       NOT NULL AUTO_INCREMENT,
  recipient_id BIGINT       NOT NULL,
  noti_type    VARCHAR(50)  NOT NULL,
  -- noti_type: 'new_assigned'(신규배정), 'reassigned'(재배정), 'deadline'(기한임박), 'notice'(공지사항)
  title        VARCHAR(255) NOT NULL,
  body         VARCHAR(500) NOT NULL,
  complaint_id BIGINT       NULL,
  notice_id    BIGINT       NULL,
  is_read      TINYINT(1)   NOT NULL DEFAULT 0,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_recipient_read (recipient_id, is_read),
  KEY idx_created (created_at),
  CONSTRAINT fk_noti_recipient FOREIGN KEY (recipient_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
