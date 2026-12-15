-- Run on existing databases before using F2A. Retain the old table as a read-only archive.
ALTER TABLE shifts ADD COLUMN IF NOT EXISTS planned_shift VARCHAR(10) NULL AFTER shift_type;
-- Fail rather than discard standalone assignments or additional assignment information.
DELIMITER //
CREATE OR REPLACE PROCEDURE tramstats_migrate_008()
BEGIN
 IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='planned_shifts') THEN
  IF EXISTS (SELECT 1 FROM planned_shifts p LEFT JOIN shifts s ON s.date=p.date WHERE s.date IS NULL OR p.status<>'planned' OR p.depot IS NOT NULL OR p.course IS NOT NULL OR p.start_time IS NOT NULL OR p.end_time IS NOT NULL OR (s.planned_shift IS NOT NULL AND NOT(s.planned_shift <=> p.shift_type))) THEN
   SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Legacy plans require manual reconciliation';
  END IF;
  UPDATE shifts s JOIN planned_shifts p ON p.date=s.date SET s.planned_shift=p.shift_type WHERE s.planned_shift IS NULL;
 END IF;
 IF NOT EXISTS (SELECT 1 FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='shifts' AND COLUMN_NAME='planned_shift' AND REFERENCED_TABLE_NAME='shift_types') THEN
  ALTER TABLE shifts ADD CONSTRAINT fk_shifts_ps FOREIGN KEY (planned_shift) REFERENCES shift_types(code);
 END IF;
END//
DELIMITER ;
CALL tramstats_migrate_008();
DROP PROCEDURE IF EXISTS tramstats_migrate_008;
INSERT IGNORE INTO schema_migrations(version) VALUES ('008_unify_shifts');
