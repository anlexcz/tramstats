ALTER TABLE photos ADD COLUMN IF NOT EXISTS vehicle_override BOOLEAN NOT NULL DEFAULT FALSE;
INSERT IGNORE INTO schema_migrations(version) VALUES ('006_photo_vehicle_override');
