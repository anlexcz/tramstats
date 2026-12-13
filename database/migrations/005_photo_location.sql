ALTER TABLE photos ADD COLUMN IF NOT EXISTS location_source ENUM('manual','pid','depot') NULL, ADD COLUMN IF NOT EXISTS location_distance_m INT UNSIGNED NULL, ADD COLUMN IF NOT EXISTS location_ref VARCHAR(150) NULL;
UPDATE photos SET location_source='manual' WHERE stop_name IS NOT NULL AND stop_name<>'' AND location_source IS NULL;
INSERT IGNORE INTO schema_migrations(version) VALUES ('005_photo_location');
