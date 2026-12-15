-- F3.1 verification: read-only, run after 009. Each result must be PASS.
SET NAMES utf8mb4;

SELECT '009 registered' AS test,
    IF(EXISTS(SELECT 1 FROM schema_migrations WHERE version='009_dictionaries'),'PASS','FAIL') AS result;

SELECT 'ON planned only' AS test,
    IF(EXISTS(SELECT 1 FROM shift_types WHERE code='ON' AND name='Odpolední nebo Noční'
        AND allow_ps=1 AND allow_ss=0 AND active=1 AND category='work'),'PASS','FAIL') AS result;

SELECT 'ON roster references' AS test,
    IF(NOT EXISTS(SELECT 1 FROM roster_days d LEFT JOIN shift_types t ON t.code=d.roster_code
        WHERE t.code IS NULL OR t.allow_ps<>1),'PASS','FAIL') AS result;

SELECT 'SS/PS permissions on existing shifts' AS test,
    IF(NOT EXISTS(SELECT 1 FROM shifts s LEFT JOIN shift_types t ON t.code=s.shift_type
        WHERE t.code IS NULL OR t.allow_ss<>1)
       AND NOT EXISTS(SELECT 1 FROM shifts s LEFT JOIN shift_types t ON t.code=s.planned_shift
        WHERE s.planned_shift IS NOT NULL AND (t.code IS NULL OR t.allow_ps<>1)),'PASS','FAIL') AS result;

SELECT 'All existing performances classified' AS test,
    IF(NOT EXISTS(SELECT 1 FROM `lines` WHERE category='unclassified'),'PASS','FAIL') AS result;

SELECT 'Non-driving mileage policy' AS test,
    IF((SELECT COUNT(*) FROM `lines` WHERE code IN ('Z','JP','Š','PLP','So','P13')
         AND km_policy='zero_if_missing')=6
       AND NOT EXISTS(SELECT 1 FROM `lines` WHERE km_policy='zero_if_missing'
         AND category NOT IN ('reserve','other_work','partial_leave'))
       AND EXISTS(SELECT 1 FROM `lines` WHERE code='P13' AND category='partial_leave'),'PASS','FAIL') AS result;

SELECT 'No positive km on non-driving performance' AS test,
    IF(NOT EXISTS(SELECT 1 FROM shift_part_lines p JOIN `lines` l ON l.code=p.line
       WHERE l.km_policy='zero_if_missing' AND p.km>0),'PASS','FAIL') AS result;

SELECT 'Roster FK protects historical usage' AS test,
    IF(EXISTS(SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS
       WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='roster_days'
       AND REFERENCED_TABLE_NAME='shift_types' AND DELETE_RULE='RESTRICT'
       AND UPDATE_RULE='RESTRICT'),'PASS','FAIL') AS result;

SELECT 'Vehicle photo FK protects historical usage' AS test,
    IF(EXISTS(SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS
       WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='vehicle_photos'
       AND REFERENCED_TABLE_NAME='vehicles' AND DELETE_RULE='RESTRICT'
       AND UPDATE_RULE='RESTRICT'),'PASS','FAIL') AS result;

SELECT 'Vehicle family consistency' AS test,
    IF(NOT EXISTS(SELECT 1 FROM vehicles v JOIN vehicle_types t ON t.code=v.type
        WHERE v.family<>t.family),'PASS','FAIL') AS result;

-- Diagnostic totals for comparison with the pre-migration backup/audit.
SELECT 'shifts' AS entity,COUNT(*) AS records FROM shifts
UNION ALL SELECT 'shift_parts',COUNT(*) FROM shift_parts
UNION ALL SELECT 'shift_part_lines',COUNT(*) FROM shift_part_lines
UNION ALL SELECT 'breaks',COUNT(*) FROM breaks
UNION ALL SELECT 'vehicles',COUNT(*) FROM vehicles
UNION ALL SELECT 'vehicle_photos',COUNT(*) FROM vehicle_photos
UNION ALL SELECT 'shift_types',COUNT(*) FROM shift_types
UNION ALL SELECT 'roster_days',COUNT(*) FROM roster_days;

SELECT category,km_policy,COUNT(*) AS codes FROM `lines` GROUP BY category,km_policy ORDER BY category,km_policy;
SELECT SUM(km) AS recorded_part_km,COUNT(*)-COUNT(km) AS unknown_part_km FROM shift_parts;
SELECT l.code,COUNT(*) AS unknown_line_km
FROM shift_part_lines p JOIN `lines` l ON l.code=p.line
WHERE p.km IS NULL AND l.km_policy='required'
GROUP BY l.code ORDER BY l.code;
SELECT code,name,display_name,category,allow_ps,allow_ss,active FROM shift_types ORDER BY sort_order,code;
