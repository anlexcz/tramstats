ALTER TABLE photo_variants MODIFY width INT UNSIGNED NULL, MODIFY height INT UNSIGNED NULL;
INSERT IGNORE INTO schema_migrations(version) VALUES ('002_photo_dimensions_nullable');
