ALTER TABLE subscription_plans
  ADD COLUMN description TEXT NULL AFTER name,
  ADD COLUMN features    TEXT NULL AFTER description,
  ADD COLUMN is_active   BOOLEAN NOT NULL DEFAULT TRUE AFTER can_view_analytics,
  ADD COLUMN updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

ALTER TABLE reviews
  ADD COLUMN status          VARCHAR(10)  NOT NULL DEFAULT 'visible' AFTER comment,
  ADD COLUMN moderation_note VARCHAR(255) NULL,
  ADD COLUMN moderated_by    INT UNSIGNED NULL,
  ADD COLUMN moderated_at    TIMESTAMP    NULL,
  ADD CONSTRAINT chk_reviews_status CHECK (status IN ('visible','hidden')),
  ADD CONSTRAINT fk_reviews_moderator FOREIGN KEY (moderated_by) REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX idx_reviews_status ON reviews(status);

ALTER TABLE agents
  ADD COLUMN verification_status       VARCHAR(12)  NOT NULL DEFAULT 'unverified' AFTER is_verified,
  ADD COLUMN verification_requested_at TIMESTAMP    NULL,
  ADD COLUMN verification_note         VARCHAR(255) NULL,
  ADD CONSTRAINT chk_agents_verif CHECK (verification_status IN ('unverified','pending','verified','rejected'));
UPDATE agents SET verification_status = 'verified' WHERE is_verified = TRUE;

ALTER TABLE properties
  ADD COLUMN amenities         TEXT         NULL AFTER description,
  ADD COLUMN contact_phone     VARCHAR(20)  NULL,
  ADD COLUMN contact_whatsapp  VARCHAR(20)  NULL;

ALTER TABLE properties DROP CHECK chk_properties_status;
ALTER TABLE properties
  ADD CONSTRAINT chk_properties_status
  CHECK (status IN ('pending','approved','rejected','sold','rented','expired','inactive'));

ALTER TABLE property_images ADD COLUMN sort_order INT NOT NULL DEFAULT 0;
UPDATE property_images SET sort_order = id;

UPDATE properties p JOIN agents a ON a.user_id = p.owner_id
   SET p.agent_id = a.id WHERE p.agent_id IS NULL;

UPDATE agents a SET rating = COALESCE(
  (SELECT ROUND(AVG(r.rating),1) FROM reviews r WHERE r.agent_id = a.id AND r.status = 'visible'), 0);
