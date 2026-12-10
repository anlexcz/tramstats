-- Preserve the existing composite primary key and all dependent foreign keys.
ALTER TABLE shift_parts
    ADD COLUMN IF NOT EXISTS id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    ADD UNIQUE KEY IF NOT EXISTS uq_shift_parts_id (id);
INSERT IGNORE INTO schema_migrations(version) VALUES ('003_shift_part_identity');
