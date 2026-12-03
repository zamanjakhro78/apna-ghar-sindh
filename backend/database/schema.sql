SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS inquiries;
DROP TABLE IF EXISTS property_images;
DROP TABLE IF EXISTS properties;
DROP TABLE IF EXISTS agents;
DROP TABLE IF EXISTS cities;
DROP TABLE IF EXISTS users;

SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE users (
    id              INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    full_name       VARCHAR(120)  NOT NULL,
    email           VARCHAR(150)  NOT NULL UNIQUE,
    phone           VARCHAR(20),
    password_hash   VARCHAR(255)  NOT NULL,
    role            VARCHAR(20)   NOT NULL DEFAULT 'user'
                        CHECK (role IN ('user', 'agent', 'admin')),
    status          VARCHAR(20)   NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active', 'suspended')),
    avatar_url      VARCHAR(255),
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE cities (
    id              INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name            VARCHAR(100)  NOT NULL UNIQUE,
    slug            VARCHAR(100)  NOT NULL UNIQUE,
    description     TEXT,
    image_url       VARCHAR(255),
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE agents (
    id                INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id           INT UNSIGNED  NOT NULL UNIQUE,
    agency_name       VARCHAR(150),
    bio               TEXT,
    experience_years  INT           DEFAULT 0,
    city_id           INT UNSIGNED,
    is_verified       BOOLEAN       NOT NULL DEFAULT FALSE,
    rating            NUMERIC(2,1)  DEFAULT 0.0,
    created_at        TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_agents_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_agents_city FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE properties (
    id              INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    title           VARCHAR(200)  NOT NULL,
    description     TEXT,
    purpose         VARCHAR(10)   NOT NULL CHECK (purpose IN ('sale', 'rent')),
    property_type   VARCHAR(20)   NOT NULL
                        CHECK (property_type IN ('house','apartment','plot','commercial','farmhouse')),
    price           NUMERIC(14,2) NOT NULL,
    price_unit      VARCHAR(10)   NOT NULL DEFAULT 'PKR',
    beds            INT           DEFAULT 0,
    baths           INT           DEFAULT 0,
    area_value      NUMERIC(10,2),
    area_unit       VARCHAR(20)   DEFAULT 'Sqyd',
    address         VARCHAR(255),
    city_id         INT UNSIGNED,
    latitude        NUMERIC(9,6),
    longitude       NUMERIC(9,6),
    status          VARCHAR(20)   NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending','approved','rejected','sold','rented')),
    is_featured     BOOLEAN       NOT NULL DEFAULT FALSE,
    views           INT           NOT NULL DEFAULT 0,
    owner_id        INT UNSIGNED  NOT NULL,
    agent_id        INT UNSIGNED,
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_properties_city  FOREIGN KEY (city_id)  REFERENCES cities(id)  ON DELETE SET NULL,
    CONSTRAINT fk_properties_owner FOREIGN KEY (owner_id) REFERENCES users(id)   ON DELETE CASCADE,
    CONSTRAINT fk_properties_agent FOREIGN KEY (agent_id) REFERENCES agents(id)  ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_properties_city ON properties(city_id);
CREATE INDEX idx_properties_type ON properties(property_type);
CREATE INDEX idx_properties_purpose ON properties(purpose);
CREATE INDEX idx_properties_status ON properties(status);
CREATE INDEX idx_properties_price ON properties(price);

CREATE TABLE property_images (
    id              INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    property_id     INT UNSIGNED  NOT NULL,
    image_url       VARCHAR(255)  NOT NULL,
    is_cover        BOOLEAN       NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_property_images_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_property_images_property ON property_images(property_id);

CREATE TABLE inquiries (
    id              INT UNSIGNED  NOT NULL AUTO_INCREMENT PRIMARY KEY,
    property_id     INT UNSIGNED,
    name            VARCHAR(120)  NOT NULL,
    email           VARCHAR(150)  NOT NULL,
    phone           VARCHAR(20),
    message         TEXT          NOT NULL,
    status          VARCHAR(20)   NOT NULL DEFAULT 'new'
                        CHECK (status IN ('new','contacted','closed')),
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_inquiries_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_inquiries_property ON inquiries(property_id);

INSERT INTO cities (name, slug, description) VALUES
    ('Thatta', 'thatta', 'Historic city known for its heritage sites, district headquarters.'),
    ('Makli', 'makli', 'Home to the UNESCO-listed Makli Necropolis.'),
    ('Gharo', 'gharo', 'Coastal town with growing farmhouse demand.'),
    ('Gujjo', 'gujjo', 'Small coastal town in District Thatta, known for fishing and farmland.'),
    ('Ghorabari', 'ghorabari', 'Rural town in District Thatta with growing residential demand.');

INSERT INTO users (full_name, email, phone, password_hash, role)
VALUES ('Admin', 'mohammadzaman825@gmail.com', '+923000000000',
        '$2b$10$sGUzm5ptbe3vprsQas/1leYZZqYZ1qnG1FrS9Nutx46T9V6G025ZW',
        'admin');

INSERT INTO properties
    (title, description, purpose, property_type, price, price_unit, beds, baths, area_value, area_unit, address, city_id, status, is_featured, owner_id)
VALUES
    ('Spacious 5-Marla House near Thatta Bypass', 'Well-built double-story house close to Thatta Bypass with easy access to the main highway. Good for a family looking to settle in District Thatta.', 'sale', 'house', 8500000, 'PKR', 4, 3, 5, 'Marla', 'Near Thatta Bypass, Thatta', 1, 'approved', TRUE, 1),
    ('2-Bed Apartment for Rent in Thatta City', 'Comfortable, ready-to-move 2-bed apartment in the heart of Thatta city, close to bazaar and schools.', 'rent', 'apartment', 25000, 'PKR', 2, 2, 900, 'Sqft', 'Thatta City Center, Thatta', 1, 'approved', FALSE, 1),
    ('Residential Plot near Makli Necropolis', 'Prime residential plot a short drive from the Makli Necropolis, suitable for building a home or guest house.', 'sale', 'plot', 3200000, 'PKR', 0, 0, 120, 'Sqyd', 'Near Makli Necropolis, Makli', 2, 'approved', TRUE, 1),
    ('Guest House near Makli Heritage Site', 'Furnished guest house available for rent near the Makli heritage area, ideal for visiting families or researchers.', 'rent', 'house', 45000, 'PKR', 3, 2, 8, 'Marla', 'Makli Heritage Road, Makli', 2, 'approved', FALSE, 1),
    ('Farmhouse with Open Land in Gharo', 'Large farmhouse with open agricultural land in Gharo, good for farming or a weekend retreat.', 'sale', 'farmhouse', 15000000, 'PKR', 4, 4, 2, 'Acre', 'Gharo Road, Gharo', 3, 'approved', TRUE, 1),
    ('Commercial Shop on Main Gharo Road', 'Ground-floor commercial shop on the main Gharo road with high foot traffic, suitable for any retail business.', 'sale', 'commercial', 6000000, 'PKR', 0, 1, 400, 'Sqft', 'Main Road, Gharo', 3, 'approved', FALSE, 1),
    ('Coastal Farmhouse in Gujjo', 'Peaceful farmhouse in Gujjo close to the coastal belt, with open land for farming or livestock.', 'sale', 'farmhouse', 9500000, 'PKR', 3, 3, 1.5, 'Acre', 'Gujjo Town, Gujjo', 4, 'approved', TRUE, 1),
    ('Family House in Ghorabari Town', 'Simple, well-maintained family house in Ghorabari town, close to the local market and mosque.', 'sale', 'house', 5200000, 'PKR', 3, 2, 6, 'Marla', 'Main Bazaar Road, Ghorabari', 5, 'approved', FALSE, 1);

INSERT INTO property_images (property_id, image_url, is_cover) VALUES
    (1, 'https://picsum.photos/seed/apnaghar-thatta-house1/800/600', TRUE),
    (2, 'https://picsum.photos/seed/apnaghar-thatta-apt1/800/600', TRUE),
    (3, 'https://picsum.photos/seed/apnaghar-makli-plot1/800/600', TRUE),
    (4, 'https://picsum.photos/seed/apnaghar-makli-guesthouse1/800/600', TRUE),
    (5, 'https://picsum.photos/seed/apnaghar-gharo-farmhouse1/800/600', TRUE),
    (6, 'https://picsum.photos/seed/apnaghar-gharo-shop1/800/600', TRUE),
    (7, 'https://picsum.photos/seed/apnaghar-gujjo-farmhouse1/800/600', TRUE),
    (8, 'https://picsum.photos/seed/apnaghar-ghorabari-house1/800/600', TRUE);

