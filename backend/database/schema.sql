SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE `agents` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int unsigned NOT NULL,
  `agency_name` varchar(150) DEFAULT NULL,
  `bio` text,
  `experience_years` int DEFAULT '0',
  `city_id` int unsigned DEFAULT NULL,
  `is_verified` tinyint(1) NOT NULL DEFAULT '0',
  `rating` decimal(2,1) DEFAULT '0.0',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `plan_id` int unsigned NOT NULL DEFAULT '1',
  `plan_started_at` timestamp NULL DEFAULT NULL,
  `plan_expires_at` timestamp NULL DEFAULT NULL,
  `profile_views` int unsigned NOT NULL DEFAULT '0',
  `verification_status` varchar(12) NOT NULL DEFAULT 'unverified',
  `verification_requested_at` timestamp NULL DEFAULT NULL,
  `verification_note` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_id` (`user_id`),
  KEY `fk_agents_city` (`city_id`),
  KEY `fk_agents_plan` (`plan_id`),
  CONSTRAINT `fk_agents_city` FOREIGN KEY (`city_id`) REFERENCES `cities` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_agents_plan` FOREIGN KEY (`plan_id`) REFERENCES `subscription_plans` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_agents_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_agents_verif` CHECK ((`verification_status` in (_utf8mb4'unverified',_utf8mb4'pending',_utf8mb4'verified',_utf8mb4'rejected')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `ai_conversations` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int unsigned NOT NULL,
  `title` varchar(120) NOT NULL DEFAULT 'New chat',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ai_conv_user` (`user_id`,`updated_at`),
  CONSTRAINT `fk_ai_conv_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `ai_messages` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `conversation_id` int unsigned NOT NULL,
  `role` varchar(10) NOT NULL,
  `body` text NOT NULL,
  `cards` text,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ai_msg_conv` (`conversation_id`,`id`),
  CONSTRAINT `fk_ai_msg_conv` FOREIGN KEY (`conversation_id`) REFERENCES `ai_conversations` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ai_messages_chk_1` CHECK ((`role` in (_utf8mb4'user',_utf8mb4'bot')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `announcements` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(150) NOT NULL,
  `message` text NOT NULL,
  `audience` varchar(20) NOT NULL DEFAULT 'all',
  `recipients` int unsigned NOT NULL DEFAULT '0',
  `created_by` int unsigned DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `bookings` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `booking_code` varchar(20) NOT NULL,
  `property_id` int unsigned NOT NULL,
  `user_id` int unsigned NOT NULL,
  `owner_id` int unsigned NOT NULL,
  `transaction_type` varchar(10) NOT NULL,
  `guest_name` varchar(120) NOT NULL,
  `guest_phone` varchar(20) NOT NULL,
  `check_in` varchar(30) DEFAULT NULL,
  `check_out` varchar(30) DEFAULT NULL,
  `months_count` smallint unsigned DEFAULT NULL,
  `buy_payment_mode` varchar(10) DEFAULT NULL,
  `buyer_cnic` varchar(15) DEFAULT NULL,
  `payment_method` varchar(30) DEFAULT NULL,
  `payment_status` varchar(20) NOT NULL DEFAULT 'pending',
  `unit_price` decimal(15,2) NOT NULL,
  `total_amount` decimal(15,2) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'upcoming',
  `cancel_reason` varchar(255) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `booking_code` (`booking_code`),
  KEY `idx_bookings_user` (`user_id`),
  KEY `idx_bookings_owner` (`owner_id`),
  KEY `fk_booking_property` (`property_id`),
  CONSTRAINT `fk_booking_owner` FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_booking_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_booking_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `bookings_chk_1` CHECK ((`transaction_type` in (_utf8mb4'rent',_utf8mb4'buy'))),
  CONSTRAINT `bookings_chk_2` CHECK ((`status` in (_utf8mb4'upcoming',_utf8mb4'completed',_utf8mb4'cancelled')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `chat_messages` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `thread_id` int unsigned NOT NULL,
  `sender_id` int unsigned NOT NULL,
  `body` varchar(2000) NOT NULL,
  `is_read` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_chat_messages_thread` (`thread_id`,`id`),
  KEY `fk_chatmsg_sender` (`sender_id`),
  CONSTRAINT `fk_chatmsg_sender` FOREIGN KEY (`sender_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_chatmsg_thread` FOREIGN KEY (`thread_id`) REFERENCES `chat_threads` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `chat_threads` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `property_id` int unsigned DEFAULT NULL,
  `buyer_id` int unsigned NOT NULL,
  `owner_id` int unsigned NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_chat_thread` (`property_id`,`buyer_id`,`owner_id`),
  KEY `idx_chat_buyer` (`buyer_id`),
  KEY `idx_chat_owner` (`owner_id`),
  CONSTRAINT `fk_chat_buyer` FOREIGN KEY (`buyer_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_chat_owner` FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_chat_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `cities` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `slug` varchar(100) NOT NULL,
  `description` text,
  `image_url` varchar(255) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `is_primary` tinyint(1) NOT NULL DEFAULT '0',
  `sort_order` int NOT NULL DEFAULT '100',
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`),
  UNIQUE KEY `slug` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `email_otps` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `email` varchar(150) NOT NULL,
  `purpose` varchar(30) NOT NULL DEFAULT 'register',
  `otp_hash` char(64) NOT NULL,
  `attempts` tinyint unsigned NOT NULL DEFAULT '0',
  `expires_at` datetime NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_email_otps_lookup` (`email`,`purpose`),
  KEY `idx_email_otps_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `favorites` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int unsigned NOT NULL,
  `property_id` int unsigned NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_favorite` (`user_id`,`property_id`),
  KEY `fk_favorites_property` (`property_id`),
  CONSTRAINT `fk_favorites_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_favorites_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `inquiries` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `property_id` int unsigned DEFAULT NULL,
  `user_id` int unsigned DEFAULT NULL,
  `name` varchar(120) NOT NULL,
  `email` varchar(150) NOT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `message` text NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'new',
  `responded_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_inquiries_property` (`property_id`),
  KEY `idx_inquiries_user` (`user_id`),
  CONSTRAINT `fk_inquiries_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_inquiries_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `chk_inquiries_status` CHECK ((`status` in (_utf8mb4'new',_utf8mb4'contacted',_utf8mb4'visit_scheduled',_utf8mb4'negotiation',_utf8mb4'deal_closed',_utf8mb4'cancelled',_utf8mb4'closed')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `notifications` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int unsigned NOT NULL,
  `type` varchar(30) NOT NULL DEFAULT 'general',
  `title` varchar(150) NOT NULL,
  `message` varchar(500) NOT NULL,
  `is_read` tinyint(1) NOT NULL DEFAULT '0',
  `related_property_id` int unsigned DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_notifications_property` (`related_property_id`),
  KEY `idx_notifications_user` (`user_id`,`is_read`),
  CONSTRAINT `fk_notifications_property` FOREIGN KEY (`related_property_id`) REFERENCES `properties` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_notifications_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `properties` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(200) NOT NULL,
  `description` text,
  `purpose` varchar(10) NOT NULL,
  `property_type` varchar(20) NOT NULL,
  `price` decimal(14,2) NOT NULL,
  `price_unit` varchar(10) NOT NULL DEFAULT 'PKR',
  `beds` int DEFAULT '0',
  `baths` int DEFAULT '0',
  `area_value` decimal(10,2) DEFAULT NULL,
  `area_unit` varchar(20) DEFAULT 'Sqyd',
  `address` varchar(255) DEFAULT NULL,
  `city_id` int unsigned DEFAULT NULL,
  `latitude` decimal(9,6) DEFAULT NULL,
  `longitude` decimal(9,6) DEFAULT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'pending',
  `is_featured` tinyint(1) NOT NULL DEFAULT '0',
  `views` int NOT NULL DEFAULT '0',
  `owner_id` int unsigned NOT NULL,
  `agent_id` int unsigned DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `rejection_reason` text,
  `featured_until` datetime DEFAULT NULL,
  `amenities` text,
  `contact_phone` varchar(20) DEFAULT NULL,
  `contact_whatsapp` varchar(20) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_properties_owner` (`owner_id`),
  KEY `fk_properties_agent` (`agent_id`),
  KEY `idx_properties_city` (`city_id`),
  KEY `idx_properties_type` (`property_type`),
  KEY `idx_properties_purpose` (`purpose`),
  KEY `idx_properties_status` (`status`),
  KEY `idx_properties_price` (`price`),
  CONSTRAINT `fk_properties_agent` FOREIGN KEY (`agent_id`) REFERENCES `agents` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_properties_city` FOREIGN KEY (`city_id`) REFERENCES `cities` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_properties_owner` FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_properties_status` CHECK ((`status` in (_utf8mb4'pending',_utf8mb4'approved',_utf8mb4'rejected',_utf8mb4'sold',_utf8mb4'rented',_utf8mb4'expired',_utf8mb4'inactive'))),
  CONSTRAINT `properties_chk_1` CHECK ((`purpose` in (_utf8mb4'sale',_utf8mb4'rent'))),
  CONSTRAINT `properties_chk_2` CHECK ((`property_type` in (_utf8mb4'house',_utf8mb4'apartment',_utf8mb4'plot',_utf8mb4'commercial',_utf8mb4'farmhouse')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `property_images` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `property_id` int unsigned NOT NULL,
  `image_url` varchar(255) NOT NULL,
  `is_cover` tinyint(1) NOT NULL DEFAULT '0',
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_property_images_property` (`property_id`),
  CONSTRAINT `fk_property_images_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `property_reviews` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `property_id` int unsigned NOT NULL,
  `user_id` int unsigned NOT NULL,
  `rating` tinyint unsigned NOT NULL,
  `comment` varchar(1000) NOT NULL DEFAULT '',
  `status` varchar(20) NOT NULL DEFAULT 'visible',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_property_review` (`property_id`,`user_id`),
  KEY `fk_preview_user` (`user_id`),
  CONSTRAINT `fk_preview_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_preview_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `property_reviews_chk_1` CHECK ((`rating` between 1 and 5)),
  CONSTRAINT `property_reviews_chk_2` CHECK ((`status` in (_utf8mb4'visible',_utf8mb4'hidden')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `reviews` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `agent_id` int unsigned NOT NULL,
  `user_id` int unsigned NOT NULL,
  `rating` tinyint NOT NULL,
  `comment` text,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `status` varchar(10) NOT NULL DEFAULT 'visible',
  `moderation_note` varchar(255) DEFAULT NULL,
  `moderated_by` int unsigned DEFAULT NULL,
  `moderated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_agent_reviewer` (`agent_id`,`user_id`),
  KEY `fk_reviews_user` (`user_id`),
  KEY `idx_reviews_agent` (`agent_id`),
  CONSTRAINT `fk_reviews_agent` FOREIGN KEY (`agent_id`) REFERENCES `agents` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_reviews_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_reviews_status` CHECK ((`status` in (_utf8mb4'visible',_utf8mb4'hidden')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `saved_searches` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int unsigned NOT NULL,
  `label` varchar(150) NOT NULL,
  `purpose` varchar(10) DEFAULT NULL,
  `property_type` varchar(20) DEFAULT NULL,
  `city_id` int unsigned DEFAULT NULL,
  `min_price` decimal(14,2) DEFAULT NULL,
  `max_price` decimal(14,2) DEFAULT NULL,
  `beds` int DEFAULT NULL,
  `baths` int DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_saved_searches_city` (`city_id`),
  KEY `idx_saved_searches_user` (`user_id`),
  CONSTRAINT `fk_saved_searches_city` FOREIGN KEY (`city_id`) REFERENCES `cities` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_saved_searches_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `subscription_plans` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(30) NOT NULL,
  `price` decimal(10,2) NOT NULL DEFAULT '0.00',
  `billing_cycle_days` int NOT NULL DEFAULT '30',
  `listing_limit` int DEFAULT NULL,
  `featured_listings_included` int NOT NULL DEFAULT '0',
  `search_boost` tinyint(1) NOT NULL DEFAULT '0',
  `analytics_access` tinyint(1) NOT NULL DEFAULT '1',
  `description` varchar(255) DEFAULT NULL,
  `sort_order` int NOT NULL DEFAULT '0',
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `duration_days` int NOT NULL DEFAULT '30',
  `code` varchar(20) DEFAULT NULL,
  `price_pkr` decimal(10,2) NOT NULL DEFAULT '0.00',
  `featured_credits` int NOT NULL DEFAULT '0',
  `can_view_analytics` tinyint(1) NOT NULL DEFAULT '0',
  `features` text,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`),
  UNIQUE KEY `unique_subscription_plan_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `tour_requests` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `property_id` int unsigned NOT NULL,
  `user_id` int unsigned NOT NULL,
  `owner_id` int unsigned NOT NULL,
  `visit_date` date NOT NULL,
  `time_slot` varchar(40) NOT NULL,
  `visitor_name` varchar(120) NOT NULL,
  `visitor_phone` varchar(20) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'pending',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_tours_user` (`user_id`),
  KEY `idx_tours_owner` (`owner_id`),
  KEY `fk_tour_property` (`property_id`),
  CONSTRAINT `fk_tour_owner` FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tour_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tour_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `tour_requests_chk_1` CHECK ((`status` in (_utf8mb4'pending',_utf8mb4'confirmed',_utf8mb4'completed',_utf8mb4'cancelled')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `transactions` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `agent_id` int unsigned NOT NULL,
  `type` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `reference_id` int unsigned DEFAULT NULL,
  `amount` decimal(10,2) NOT NULL DEFAULT '0.00',
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'success',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `payment_method` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `payment_reference` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `starts_at` timestamp NULL DEFAULT NULL,
  `expires_at` timestamp NULL DEFAULT NULL,
  `confirmed_by` int unsigned DEFAULT NULL,
  `confirmed_at` timestamp NULL DEFAULT NULL,
  `note` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `receipt_url` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_transactions_agent` (`agent_id`),
  KEY `idx_transactions_created` (`created_at`),
  CONSTRAINT `fk_transactions_agent` FOREIGN KEY (`agent_id`) REFERENCES `agents` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_transactions_status` CHECK ((`status` in (_utf8mb4'success',_utf8mb4'pending',_utf8mb4'failed'))),
  CONSTRAINT `chk_transactions_type` CHECK ((`type` in (_utf8mb4'subscription',_utf8mb4'featured')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `users` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `full_name` varchar(120) NOT NULL,
  `email` varchar(150) NOT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `whatsapp` varchar(20) DEFAULT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` varchar(20) NOT NULL DEFAULT 'user',
  `status` varchar(20) NOT NULL DEFAULT 'active',
  `avatar_url` varchar(255) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `email_verified` tinyint(1) NOT NULL DEFAULT '0',
  `email_verify_token` varchar(255) DEFAULT NULL,
  `email_verify_expires` timestamp NULL DEFAULT NULL,
  `auth_provider` varchar(20) NOT NULL DEFAULT 'local',
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  CONSTRAINT `chk_users_role` CHECK ((`role` in (_utf8mb4'user',_utf8mb4'owner',_utf8mb4'agent',_utf8mb4'admin'))),
  CONSTRAINT `users_chk_2` CHECK ((`status` in (_utf8mb4'active',_utf8mb4'suspended')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO `cities` (`id`, `name`, `slug`, `description`, `image_url`, `is_active`, `is_primary`, `sort_order`) VALUES
  (2, 'Thatta', 'thatta', 'Historic city known for its heritage sites.', 'assets/cities/thatta.svg', 1, 1, 1),
  (3, 'Makli', 'makli', 'Home to the UNESCO-listed Makli Necropolis.', 'assets/cities/makli.svg', 1, 1, 3),
  (4, 'Gharo', 'gharo', 'Coastal town with growing farmhouse demand.', 'assets/cities/gharo.svg', 1, 1, 2);

INSERT INTO `subscription_plans` (`id`, `name`, `price`, `billing_cycle_days`, `listing_limit`, `featured_listings_included`, `search_boost`, `analytics_access`, `description`, `sort_order`, `is_active`, `duration_days`, `code`, `price_pkr`, `featured_credits`, `can_view_analytics`, `features`) VALUES
  (1, 'Free', '0.00', 30, 3, 0, 0, 1, 'Get started at no cost — up to 3 active listings.', 1, 1, 30, 'FREE', '0.00', 0, 0, 'Up to 3 active listings\nListings reviewed and published by admin\nReceive buyer inquiries & leads\nPublic agent profile'),
  (2, 'Basic', '1500.00', 30, 10, 1, 0, 1, '10 active listings with 1 free featured boost a month.', 2, 1, 30, 'BASIC', '1500.00', 1, 0, 'Up to 10 active listings\n1 Featured boost every month (7 days on top)\nGold \"Featured\" badge on boosted listing\nLeads, visit & booking requests\nEmail + in-app plan reminders'),
  (3, 'Pro', '3500.00', 30, 30, 3, 1, 1, '30 active listings, higher search ranking, 3 free featured boosts.', 3, 1, 30, 'PRO', '3500.00', 3, 0, 'Up to 30 active listings\n3 Featured boosts every month (7 days each)\nFeatured listings shown first in search\nGold Featured badge + home page placement\nLeads, visits & bookings dashboard'),
  (4, 'Premium', '6000.00', 30, NULL, 6, 1, 1, 'Unlimited active listings, top search ranking, 6 free featured boosts.', 4, 1, 30, 'PREMIUM', '6000.00', 6, 0, 'Unlimited active listings\n6 Featured boosts every month (7 days each)\nFeatured listings shown first in search\nGold Featured badge + home page placement\nEmail + in-app plan reminders');

SET FOREIGN_KEY_CHECKS = 1;
