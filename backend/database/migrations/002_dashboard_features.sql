ALTER TABLE users
  ADD COLUMN whatsapp VARCHAR(20) NULL AFTER phone;

ALTER TABLE inquiries
  ADD COLUMN user_id INT UNSIGNED NULL AFTER property_id,
  ADD CONSTRAINT fk_inquiries_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX idx_inquiries_user ON inquiries(user_id);

ALTER TABLE agents
  ADD COLUMN profile_views INT UNSIGNED NOT NULL DEFAULT 0;

ALTER TABLE properties
  ADD COLUMN rejection_reason VARCHAR(500) NULL;

CREATE TABLE favorites (
    id              INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id         INT UNSIGNED  NOT NULL,
    property_id     INT UNSIGNED  NOT NULL,
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY unique_user_property (user_id, property_id),
    CONSTRAINT fk_favorites_user     FOREIGN KEY (user_id)     REFERENCES users(id)      ON DELETE CASCADE,
    CONSTRAINT fk_favorites_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_favorites_user ON favorites(user_id);

CREATE TABLE saved_searches (
    id              INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id         INT UNSIGNED  NOT NULL,
    label           VARCHAR(150)  NOT NULL,
    purpose         VARCHAR(10)   NULL CHECK (purpose IN ('sale', 'rent')),
    property_type   VARCHAR(20)   NULL,
    city_id         INT UNSIGNED  NULL,
    min_price       NUMERIC(14,2) NULL,
    max_price       NUMERIC(14,2) NULL,
    beds            INT           NULL,
    baths           INT           NULL,
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_saved_searches_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_saved_searches_city FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_saved_searches_user ON saved_searches(user_id);

CREATE TABLE notifications (
    id              INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id         INT UNSIGNED  NOT NULL,
    type            VARCHAR(30)   NOT NULL DEFAULT 'general'
                        CHECK (type IN ('property_approved','property_rejected','new_inquiry','inquiry_update','general')),
    title           VARCHAR(150)  NOT NULL,
    message         VARCHAR(500)  NOT NULL,
    is_read         BOOLEAN       NOT NULL DEFAULT FALSE,
    related_property_id INT UNSIGNED NULL,
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_notifications_user     FOREIGN KEY (user_id)             REFERENCES users(id)      ON DELETE CASCADE,
    CONSTRAINT fk_notifications_property FOREIGN KEY (related_property_id) REFERENCES properties(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_notifications_user ON notifications(user_id, is_read);

CREATE TABLE reviews (
    id              INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    agent_id        INT UNSIGNED  NOT NULL,
    user_id         INT UNSIGNED  NOT NULL,
    rating          TINYINT       NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment         TEXT,
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY unique_agent_reviewer (agent_id, user_id),
    CONSTRAINT fk_reviews_agent FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE,
    CONSTRAINT fk_reviews_user  FOREIGN KEY (user_id)  REFERENCES users(id)  ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_reviews_agent ON reviews(agent_id);
