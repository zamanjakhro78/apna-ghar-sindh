CREATE TABLE subscription_plans (
    id                  INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    code                VARCHAR(20)   NOT NULL UNIQUE,
    name                VARCHAR(50)   NOT NULL,
    price_pkr           NUMERIC(10,2) NOT NULL DEFAULT 0,
    billing_cycle_days  INT           NOT NULL DEFAULT 30,
    listing_limit       INT           NULL,
    featured_credits    INT           NOT NULL DEFAULT 0,
    can_view_analytics  BOOLEAN       NOT NULL DEFAULT FALSE,
    sort_order          INT           NOT NULL DEFAULT 0,
    created_at          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO subscription_plans (code, name, price_pkr, billing_cycle_days, listing_limit, featured_credits, can_view_analytics, sort_order) VALUES
    ('free',    'Free',    0,    30, 2,    0, FALSE, 1),
    ('basic',   'Basic',   1500, 30, 8,    0, FALSE, 2),
    ('pro',     'Pro',     3500, 30, 20,   1, TRUE,  3),
    ('premium', 'Premium', 6000, 30, NULL, 3, TRUE,  4);

ALTER TABLE agents
  ADD COLUMN plan_id         INT UNSIGNED NULL AFTER is_verified,
  ADD COLUMN plan_started_at TIMESTAMP    NULL AFTER plan_id,
  ADD COLUMN plan_expires_at TIMESTAMP    NULL AFTER plan_started_at,
  ADD CONSTRAINT fk_agents_plan FOREIGN KEY (plan_id) REFERENCES subscription_plans(id) ON DELETE SET NULL;

UPDATE agents SET plan_id = (SELECT id FROM subscription_plans WHERE code = 'free'), plan_started_at = NOW()
WHERE plan_id IS NULL;

CREATE TABLE transactions (
    id              INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    agent_id        INT UNSIGNED  NOT NULL,
    type            VARCHAR(20)   NOT NULL CHECK (type IN ('subscription','featured')),
    reference_id    INT UNSIGNED  NULL,
    amount          NUMERIC(10,2) NOT NULL DEFAULT 0,
    status          VARCHAR(20)   NOT NULL DEFAULT 'success' CHECK (status IN ('success','pending','failed')),
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_transactions_agent FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_transactions_agent ON transactions(agent_id);
CREATE INDEX idx_transactions_created ON transactions(created_at);

ALTER TABLE properties
  ADD COLUMN featured_until TIMESTAMP NULL AFTER is_featured;

SET @old_chk := (
  SELECT cc.CONSTRAINT_NAME FROM information_schema.CHECK_CONSTRAINTS cc
  JOIN information_schema.TABLE_CONSTRAINTS tc
    ON tc.CONSTRAINT_SCHEMA = cc.CONSTRAINT_SCHEMA AND tc.CONSTRAINT_NAME = cc.CONSTRAINT_NAME
  WHERE tc.TABLE_SCHEMA = DATABASE() AND tc.TABLE_NAME = 'properties' AND tc.CONSTRAINT_TYPE = 'CHECK'
    AND cc.CHECK_CLAUSE LIKE '%pending%' AND cc.CHECK_CLAUSE LIKE '%rented%'
  LIMIT 1
);
SET @sql := IF(@old_chk IS NOT NULL, CONCAT('ALTER TABLE properties DROP CHECK `', @old_chk, '`'), 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

ALTER TABLE properties
  ADD CONSTRAINT chk_properties_status CHECK (status IN ('pending','approved','rejected','sold','rented','expired'));

SET @old_chk2 := (
  SELECT cc.CONSTRAINT_NAME FROM information_schema.CHECK_CONSTRAINTS cc
  JOIN information_schema.TABLE_CONSTRAINTS tc
    ON tc.CONSTRAINT_SCHEMA = cc.CONSTRAINT_SCHEMA AND tc.CONSTRAINT_NAME = cc.CONSTRAINT_NAME
  WHERE tc.TABLE_SCHEMA = DATABASE() AND tc.TABLE_NAME = 'inquiries' AND tc.CONSTRAINT_TYPE = 'CHECK'
    AND cc.CHECK_CLAUSE LIKE '%new%' AND cc.CHECK_CLAUSE LIKE '%contacted%'
  LIMIT 1
);
SET @sql2 := IF(@old_chk2 IS NOT NULL, CONCAT('ALTER TABLE inquiries DROP CHECK `', @old_chk2, '`'), 'SELECT 1');
PREPARE stmt2 FROM @sql2; EXECUTE stmt2; DEALLOCATE PREPARE stmt2;

ALTER TABLE inquiries
  ADD CONSTRAINT chk_inquiries_status CHECK (status IN ('new','contacted','visit_scheduled','negotiation','deal_closed','cancelled','closed'));
