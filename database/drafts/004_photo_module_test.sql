-- F2 draft 004: TEST COPY ONLY. Not an installable production migration.
-- Requires migration 003. Execute with --abort-source-on-error.
-- MariaDB DDL implicitly commits; restore the disposable copy on failure.
DELIMITER //
BEGIN NOT ATOMIC
    IF DATABASE() IS NULL OR DATABASE() NOT IN ('tramstats_f2_restore','tramstats_test') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'F2 draft requires a disposable test database';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='shift_parts' AND column_name='id' AND extra LIKE '%auto_increment%') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration 003 is required';
    END IF;
END//
DELIMITER ;

DROP TABLE shift_part_photos, shift_photos, vehicle_photos, photo_variants;
DROP TABLE photos;

CREATE TABLE photos (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    sha256 BINARY(32) NOT NULL UNIQUE,
    original_name VARCHAR(255) NOT NULL,
    original_file VARCHAR(512) NOT NULL UNIQUE,
    mime VARCHAR(64) NOT NULL,
    size_bytes BIGINT UNSIGNED NOT NULL,
    width INT UNSIGNED NOT NULL,
    height INT UNSIGNED NOT NULL,
    taken_at DATETIME NULL,
    taken_at_source ENUM('unknown','exif','manual') NOT NULL DEFAULT 'unknown',
    utc_offset_minutes SMALLINT NULL,
    time_zone VARCHAR(64) NULL,
    latitude DECIMAL(9,6) NULL,
    longitude DECIMAL(9,6) NULL,
    orientation TINYINT UNSIGNED NULL,
    stop_name VARCHAR(150) NULL,
    description TEXT NULL,
    auto_match_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    status ENUM('pending','ready','failed') NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_photos_taken_at (taken_at),
    CHECK (size_bytes > 0 AND width > 0 AND height > 0),
    CHECK (orientation IS NULL OR orientation BETWEEN 1 AND 8),
    CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
    CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
    CHECK (utc_offset_minutes IS NULL OR utc_offset_minutes BETWEEN -840 AND 840),
    CHECK ((taken_at IS NULL AND taken_at_source='unknown') OR (taken_at IS NOT NULL AND taken_at_source<>'unknown'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE photo_variants (
    photo_id BIGINT UNSIGNED NOT NULL,
    variant ENUM('web','thumb') NOT NULL,
    file VARCHAR(512) NOT NULL UNIQUE,
    mime VARCHAR(64) NOT NULL,
    width INT UNSIGNED NOT NULL,
    height INT UNSIGNED NOT NULL,
    size_bytes BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (photo_id,variant),
    FOREIGN KEY (photo_id) REFERENCES photos(id) ON DELETE CASCADE,
    CHECK (width > 0 AND height > 0 AND size_bytes > 0),
    CHECK (GREATEST(width,height) <= IF(variant='web',2000,400))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE shift_photos (
    shift_date DATE NOT NULL,
    photo_id BIGINT UNSIGNED NOT NULL,
    source ENUM('auto','manual') NOT NULL DEFAULT 'manual',
    sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (shift_date,photo_id),
    FOREIGN KEY (shift_date) REFERENCES shifts(date) ON DELETE CASCADE,
    FOREIGN KEY (photo_id) REFERENCES photos(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE shift_part_photos (
    part_id BIGINT UNSIGNED NOT NULL,
    photo_id BIGINT UNSIGNED NOT NULL,
    source ENUM('auto','manual') NOT NULL DEFAULT 'manual',
    PRIMARY KEY (part_id,photo_id),
    FOREIGN KEY (part_id) REFERENCES shift_parts(id) ON DELETE CASCADE,
    FOREIGN KEY (photo_id) REFERENCES photos(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE vehicle_photos (
    vehicle_id VARCHAR(16) NOT NULL,
    photo_id BIGINT UNSIGNED NOT NULL,
    source ENUM('derived','manual') NOT NULL DEFAULT 'manual',
    PRIMARY KEY (vehicle_id,photo_id),
    FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
    FOREIGN KEY (photo_id) REFERENCES photos(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- Deliberately do not record migration 004 until the complete application is ready.
