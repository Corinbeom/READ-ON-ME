-- #58 B1: 사용자가 고른 도서관 한 곳(정보나루 libCode)
ALTER TABLE users ADD COLUMN library_code VARCHAR(20);
ALTER TABLE users ADD COLUMN library_name VARCHAR(100);
