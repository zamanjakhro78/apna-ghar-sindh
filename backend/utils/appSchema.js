// Tables used by the mobile app features (bookings, tours, chat, property reviews).
// Created automatically on server start by ensureSchema(); the same SQL is in
// database/migrations/007_mobile_app_features.sql for manual setup.
const APP_TABLES = [
  `CREATE TABLE IF NOT EXISTS property_reviews (
    id            INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    property_id   INT UNSIGNED  NOT NULL,
    user_id       INT UNSIGNED  NOT NULL,
    rating        TINYINT UNSIGNED NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment       VARCHAR(1000) NOT NULL DEFAULT '',
    status        VARCHAR(20)   NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','hidden')),
    created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_property_review (property_id, user_id),
    CONSTRAINT fk_preview_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
    CONSTRAINT fk_preview_user     FOREIGN KEY (user_id)     REFERENCES users(id)      ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS tour_requests (
    id            INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    property_id   INT UNSIGNED  NOT NULL,
    user_id       INT UNSIGNED  NOT NULL,
    owner_id      INT UNSIGNED  NOT NULL,
    visit_date    DATE          NOT NULL,
    time_slot     VARCHAR(40)   NOT NULL,
    visitor_name  VARCHAR(120)  NOT NULL,
    visitor_phone VARCHAR(20)   NOT NULL,
    status        VARCHAR(20)   NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','confirmed','completed','cancelled')),
    created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_tours_user (user_id),
    INDEX idx_tours_owner (owner_id),
    CONSTRAINT fk_tour_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
    CONSTRAINT fk_tour_user     FOREIGN KEY (user_id)     REFERENCES users(id)      ON DELETE CASCADE,
    CONSTRAINT fk_tour_owner    FOREIGN KEY (owner_id)    REFERENCES users(id)      ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS bookings (
    id               INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    booking_code     VARCHAR(20)   NOT NULL UNIQUE,
    property_id      INT UNSIGNED  NOT NULL,
    user_id          INT UNSIGNED  NOT NULL,
    owner_id         INT UNSIGNED  NOT NULL,
    transaction_type VARCHAR(10)   NOT NULL CHECK (transaction_type IN ('rent','buy')),
    guest_name       VARCHAR(120)  NOT NULL,
    guest_phone      VARCHAR(20)   NOT NULL,
    check_in         VARCHAR(30)   NULL,
    check_out        VARCHAR(30)   NULL,
    months_count     SMALLINT UNSIGNED NULL,
    buy_payment_mode VARCHAR(10)   NULL,
    buyer_cnic       VARCHAR(15)   NULL,
    payment_method   VARCHAR(30)   NULL,
    payment_status   VARCHAR(20)   NOT NULL DEFAULT 'pending',
    unit_price       DECIMAL(15,2) NOT NULL,
    total_amount     DECIMAL(15,2) NOT NULL,
    status           VARCHAR(20)   NOT NULL DEFAULT 'upcoming'
                       CHECK (status IN ('upcoming','completed','cancelled')),
    cancel_reason    VARCHAR(255)  NULL,
    created_at       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_bookings_user (user_id),
    INDEX idx_bookings_owner (owner_id),
    CONSTRAINT fk_booking_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
    CONSTRAINT fk_booking_user     FOREIGN KEY (user_id)     REFERENCES users(id)      ON DELETE CASCADE,
    CONSTRAINT fk_booking_owner    FOREIGN KEY (owner_id)    REFERENCES users(id)      ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS chat_threads (
    id            INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    property_id   INT UNSIGNED  NULL,
    buyer_id      INT UNSIGNED  NOT NULL,
    owner_id      INT UNSIGNED  NOT NULL,
    created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_chat_thread (property_id, buyer_id, owner_id),
    INDEX idx_chat_buyer (buyer_id),
    INDEX idx_chat_owner (owner_id),
    CONSTRAINT fk_chat_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE SET NULL,
    CONSTRAINT fk_chat_buyer    FOREIGN KEY (buyer_id)    REFERENCES users(id)      ON DELETE CASCADE,
    CONSTRAINT fk_chat_owner    FOREIGN KEY (owner_id)    REFERENCES users(id)      ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS chat_messages (
    id            INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    thread_id     INT UNSIGNED  NOT NULL,
    sender_id     INT UNSIGNED  NOT NULL,
    body          VARCHAR(2000) NOT NULL,
    is_read       BOOLEAN       NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_chat_messages_thread (thread_id, id),
    CONSTRAINT fk_chatmsg_thread FOREIGN KEY (thread_id) REFERENCES chat_threads(id) ON DELETE CASCADE,
    CONSTRAINT fk_chatmsg_sender FOREIGN KEY (sender_id) REFERENCES users(id)        ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // Apna AI assistant: each signed-in user's saved conversations.
  `CREATE TABLE IF NOT EXISTS ai_conversations (
    id            INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id       INT UNSIGNED  NOT NULL,
    title         VARCHAR(120)  NOT NULL DEFAULT 'New chat',
    created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_ai_conv_user (user_id, updated_at),
    CONSTRAINT fk_ai_conv_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS ai_messages (
    id              INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    conversation_id INT UNSIGNED  NOT NULL,
    role            VARCHAR(10)   NOT NULL CHECK (role IN ('user','bot')),
    body            TEXT          NOT NULL,
    cards           TEXT          NULL,
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_ai_msg_conv (conversation_id, id),
    CONSTRAINT fk_ai_msg_conv FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

module.exports = { APP_TABLES };
