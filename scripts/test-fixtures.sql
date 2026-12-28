-- Synthetic test database only; load before migration 009.
INSERT IGNORE INTO shift_types(code,name) VALUES ('R','Ranní'),('O','Odpolední'),('N','Noční'),('CD','Celodenní'),('Š','Šejdr'),('TEST','Test');
INSERT IGNORE INTO `lines`(code,name) VALUES ('TEST','Test');
