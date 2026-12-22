-- 사용자가 직접 적은 읽은 쪽만 저장한다. 전체 쪽수는 예스24 약관 때문에 DB에 두지 않는다.
ALTER TABLE user_book_status ADD COLUMN current_page INTEGER CHECK (current_page > 0);
