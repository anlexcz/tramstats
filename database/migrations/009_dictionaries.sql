-- F3.1: dictionary metadata. MariaDB 10.11; run after 008.
-- No shift, part, kilometre, roster-day or photo records are rewritten.
-- DDL commits implicitly: take a database backup before running.
SET NAMES utf8mb4;

DELIMITER //
CREATE OR REPLACE PROCEDURE tramstats_migrate_009()
migration: BEGIN
    IF EXISTS (SELECT 1 FROM schema_migrations WHERE version='009_dictionaries') THEN
        LEAVE migration;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version='008_unify_shifts') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Migration 008 is required';
    END IF;

    -- Unknown future codes must be classified explicitly. Never infer zero km.
    ALTER TABLE `lines`
        ADD COLUMN IF NOT EXISTS category ENUM('unclassified','day','night','replacement','manipulation','training_drive','reserve','other_work','partial_leave','special_service') NOT NULL DEFAULT 'unclassified',
        ADD COLUMN IF NOT EXISTS km_policy ENUM('required','zero_if_missing') NOT NULL DEFAULT 'required',
        ADD COLUMN IF NOT EXISTS show_overview ENUM('always','conditional','never') NOT NULL DEFAULT 'always';

    UPDATE `lines` SET category=CASE
        WHEN code IN ('1','2','3','4','5','6','7','8','9','10','11','12','13','14','15','16','17','18','19','20','21','22','23','24','25','26','27','29','30','31','32','34','35','36','37','39','40') THEN 'day'
        WHEN code IN ('91','92','93','94','95','99') THEN 'night'
        WHEN code IN ('46','47') THEN 'replacement'
        WHEN code IN ('MJ','62') THEN 'manipulation'
        WHEN code='73' THEN 'training_drive'
        WHEN code='Z' THEN 'reserve'
        WHEN code IN ('JP','PLP','So','Š') THEN 'other_work'
        WHEN code='P13' THEN 'partial_leave'
        WHEN code IN ('72','79','82','90') THEN 'special_service'
        ELSE 'unclassified' END,
        km_policy=CASE WHEN code IN ('Z','JP','PLP','So','Š','P13') THEN 'zero_if_missing' ELSE 'required' END,
        show_overview=CASE WHEN code='JP' THEN 'never' WHEN code='MJ' THEN 'conditional' ELSE 'always' END;

    ALTER TABLE shift_types
        ADD COLUMN IF NOT EXISTS display_name VARCHAR(100) NULL,
        ADD COLUMN IF NOT EXISTS category ENUM('other','work','free','sick') NOT NULL DEFAULT 'other',
        ADD COLUMN IF NOT EXISTS allow_ps BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS allow_ss BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 99,
        ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

    INSERT INTO shift_types(code,name) VALUES ('ON','Odpolední nebo Noční')
        ON DUPLICATE KEY UPDATE code=VALUES(code);

    UPDATE shift_types SET
        display_name=CASE code
            WHEN 'VVS' THEN 'Volno za svátek'
            WHEN 'KS' THEN 'Neplacené volno'
            WHEN 'P3' THEN 'Osobní překážka'
            WHEN 'P12' THEN 'Překážka zaměstnavatele'
            WHEN 'P7' THEN 'Překážka – Covid-19'
            WHEN 'P16' THEN 'Sick day'
            WHEN 'PN' THEN 'Nemocenská'
            ELSE name END,
        category=CASE
            WHEN code IN ('R','O','CD','Š','N','MD','RŠ','OŠ','ON') THEN 'work'
            WHEN code IN ('V','VVS','D','KS','P3','P12','P7') THEN 'free'
            WHEN code IN ('P16','PN') THEN 'sick'
            ELSE 'other' END,
        allow_ps=CASE WHEN code IN ('R','O','CD','Š','N','MD','RŠ','OŠ','ON','V') THEN TRUE ELSE FALSE END,
        allow_ss=CASE WHEN code IN ('R','O','CD','Š','N','V','VVS','D','KS','P3','P12','P7','P16','PN') THEN TRUE ELSE FALSE END,
        sort_order=CASE code
            WHEN 'R' THEN 10 WHEN 'O' THEN 20 WHEN 'CD' THEN 30
            WHEN 'Š' THEN 40 WHEN 'N' THEN 50 WHEN 'MD' THEN 60
            WHEN 'RŠ' THEN 70 WHEN 'OŠ' THEN 80 WHEN 'ON' THEN 90
            WHEN 'V' THEN 100 WHEN 'VVS' THEN 110 WHEN 'D' THEN 120
            WHEN 'KS' THEN 130 WHEN 'P3' THEN 140 WHEN 'P12' THEN 150
            WHEN 'P7' THEN 160 WHEN 'P16' THEN 170 WHEN 'PN' THEN 180
            ELSE 999 END;

    -- Check existing usage before adding protection. Do not repair history by guessing.
    IF EXISTS (SELECT 1 FROM shifts s JOIN shift_types t ON t.code=s.shift_type WHERE t.allow_ss=FALSE)
       OR EXISTS (SELECT 1 FROM shifts s JOIN shift_types t ON t.code=s.planned_shift WHERE t.allow_ps=FALSE)
       OR EXISTS (SELECT 1 FROM roster_days d LEFT JOIN shift_types t ON t.code=d.roster_code WHERE t.code IS NULL OR t.allow_ps=FALSE) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Dictionary shift/roster codes require manual reconciliation';
    END IF;

    -- Turnus references were previously not protected by a foreign key.
    IF NOT EXISTS (SELECT 1 FROM information_schema.KEY_COLUMN_USAGE
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='roster_days'
          AND COLUMN_NAME='roster_code' AND REFERENCED_TABLE_NAME='shift_types'
          AND REFERENCED_COLUMN_NAME='code') THEN
        ALTER TABLE roster_days ADD CONSTRAINT fk_roster_shift_type
            FOREIGN KEY (roster_code) REFERENCES shift_types(code) ON DELETE RESTRICT ON UPDATE RESTRICT;
    END IF;

    -- Do not silently remove photos of an unused-in-shifts vehicle.
    IF EXISTS (SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='vehicle_photos'
          AND REFERENCED_TABLE_NAME='vehicles' AND DELETE_RULE='CASCADE') THEN
        ALTER TABLE vehicle_photos DROP FOREIGN KEY vehicle_photos_ibfk_1,
            ADD CONSTRAINT fk_vehicle_photos_vehicle FOREIGN KEY (vehicle_id)
                REFERENCES vehicles(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
    END IF;

    INSERT INTO schema_migrations(version) VALUES ('009_dictionaries');
END//
DELIMITER ;
CALL tramstats_migrate_009();
DROP PROCEDURE IF EXISTS tramstats_migrate_009;
