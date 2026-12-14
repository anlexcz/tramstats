-- Individual accepted audit findings; no changes to shift records.
CREATE TABLE IF NOT EXISTS audit_exceptions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 shift_date DATE NOT NULL,
 rule_code VARCHAR(12) NOT NULL,
 target_key VARCHAR(64) NOT NULL,
 fingerprint CHAR(64) NOT NULL,
 reason TEXT NOT NULL,
 accepted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 accepted_by BIGINT UNSIGNED NULL,
 UNIQUE KEY uq_audit_exception (shift_date,rule_code,target_key,fingerprint),
 FOREIGN KEY (accepted_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
INSERT IGNORE INTO schema_migrations(version) VALUES ('007_audit_exceptions');
