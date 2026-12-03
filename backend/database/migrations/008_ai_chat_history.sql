-- Apna AI assistant: saved conversations per signed-in user.
-- server.js creates these automatically (utils/ensureSchema.js); this file is for manual setup.

CREATE TABLE IF NOT EXISTS ai_conversations (
    id            INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id       INT UNSIGNED  NOT NULL,
    title         VARCHAR(120)  NOT NULL DEFAULT 'New chat',
    created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_ai_conv_user (user_id, updated_at),
    CONSTRAINT fk_ai_conv_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ai_messages (
    id              INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    conversation_id INT UNSIGNED  NOT NULL,
    role            VARCHAR(10)   NOT NULL CHECK (role IN ('user','bot')),
    body            TEXT          NOT NULL,
    cards           TEXT          NULL,
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_ai_msg_conv (conversation_id, id),
    CONSTRAINT fk_ai_msg_conv FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
