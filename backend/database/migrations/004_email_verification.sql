ALTER TABLE users
  ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT FALSE AFTER status,
  ADD COLUMN email_verify_token VARCHAR(255) NULL AFTER email_verified,
  ADD COLUMN email_verify_expires TIMESTAMP NULL AFTER email_verify_token,
  ADD COLUMN auth_provider VARCHAR(20) NOT NULL DEFAULT 'local' AFTER email_verify_expires;

UPDATE users SET email_verified = TRUE WHERE email_verified = FALSE;

CREATE INDEX idx_users_verify_token ON users(email_verify_token);
