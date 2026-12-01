-- ================================================================
-- CivicFlow 프로필 사진 · 부서원 근무 현황 · 일정 배정 마이그레이션
-- 변경: users(컬럼 2개 추가), officer_schedules(컬럼 2개·인덱스·FK 추가), work_status_records(신규)
-- 기존 데이터는 삭제·변경하지 않으며, 추가되는 컬럼은 모두 NULL 허용이다.
-- 실행 전 Railway 백업 권장 (ALTER 2건 포함)
-- ================================================================

-- 1) 프로필 사진: 표시용 주소 + Cloudinary 파일 식별자(변경·삭제 시 이전 파일 제거용)
ALTER TABLE users
  ADD COLUMN profile_image_url       VARCHAR(500) NULL,
  ADD COLUMN profile_image_public_id VARCHAR(255) NULL;

-- 2) 부서원 근무 상태: 하루 1행 (기간 등록은 날짜별 행으로 펼쳐 저장), 등록이 없으면 '미등록'
CREATE TABLE IF NOT EXISTS work_status_records (
  id          BIGINT       NOT NULL AUTO_INCREMENT,
  user_id     BIGINT       NOT NULL,
  status_date DATE         NOT NULL,
  status      ENUM('working','trip','leave') NOT NULL,
  memo        VARCHAR(255) NULL,
  created_by  BIGINT       NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_status_user_date (user_id, status_date),
  KEY idx_status_date (status_date),
  CONSTRAINT fk_status_user    FOREIGN KEY (user_id)    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_status_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3) 일정 배정: assigned_by 가 있으면 관리자가 배정한 일정, assign_group_id 로 복수 담당자 일정을 묶는다
ALTER TABLE officer_schedules
  ADD COLUMN assigned_by     BIGINT   NULL,
  ADD COLUMN assign_group_id CHAR(36) NULL,
  ADD KEY idx_schedule_group (assign_group_id),
  ADD KEY idx_schedule_assigned_by (assigned_by),
  ADD CONSTRAINT fk_schedule_assigned_by FOREIGN KEY (assigned_by) REFERENCES users (id) ON DELETE SET NULL;

-- ================================================================
-- 실행 후 확인 (읽기 전용)
--   SHOW COLUMNS FROM users LIKE 'profile_image%';
--   SHOW COLUMNS FROM officer_schedules LIKE 'assign%';
--   SHOW CREATE TABLE work_status_records;
-- ================================================================
