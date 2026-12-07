-- 갈피 검색이 검수 목록(CORPUS)에서 고를지, 사용자의 '읽고 싶은 책'(MY_LIST)에서 고를지.
ALTER TABLE ai_search_jobs ADD COLUMN source VARCHAR(16) NOT NULL DEFAULT 'CORPUS';
