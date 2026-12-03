CREATE TABLE IF NOT EXISTS email_otps (
    id            INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    email         VARCHAR(150)  NOT NULL,
    purpose       VARCHAR(30)   NOT NULL DEFAULT 'register',
    otp_hash      CHAR(64)      NOT NULL,
    attempts      TINYINT UNSIGNED NOT NULL DEFAULT 0,
    expires_at    DATETIME      NOT NULL,
    created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_email_otps_lookup (email, purpose),
    INDEX idx_email_otps_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @old_role_chk := (
  SELECT cc.CONSTRAINT_NAME FROM information_schema.CHECK_CONSTRAINTS cc
  JOIN information_schema.TABLE_CONSTRAINTS tc
    ON tc.CONSTRAINT_NAME = cc.CONSTRAINT_NAME AND tc.CONSTRAINT_SCHEMA = cc.CONSTRAINT_SCHEMA
  WHERE tc.TABLE_SCHEMA = DATABASE() AND tc.TABLE_NAME = 'users' AND tc.CONSTRAINT_TYPE = 'CHECK'
    AND cc.CHECK_CLAUSE LIKE '%agent%' AND cc.CHECK_CLAUSE LIKE '%admin%' AND cc.CHECK_CLAUSE NOT LIKE '%owner%'
  LIMIT 1
);
SET @sql := IF(@old_role_chk IS NOT NULL, CONCAT('ALTER TABLE users DROP CHECK `', @old_role_chk, '`'), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_new_chk := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND CONSTRAINT_NAME = 'chk_users_role'
);
SET @sql2 := IF(@has_new_chk = 0,
  "ALTER TABLE users ADD CONSTRAINT chk_users_role CHECK (role IN ('user','owner','agent','admin'))",
  'SELECT 1');
PREPARE stmt2 FROM @sql2; EXECUTE stmt2; DEALLOCATE PREPARE stmt2;
