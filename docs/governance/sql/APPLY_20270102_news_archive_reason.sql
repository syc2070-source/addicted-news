-- ============================================================
-- APPLY_20270102_news_archive_reason.sql — NEWS-ADDICT-9 ■4 나 (중독뉴스 · 지시서 규칙 8 이 허용한 열 하나)
-- 내용: articles.archive_reason text NULL — 「보관한 까닭」. 이 판부터 새로 보관하는 줄에만 적는다(전에 보관한 줄은 NULL 그대로).
-- 있는 값은 하나도 바꾸지 않는다(UPDATE 0 · 기본값 없음 → 표를 다시 쓰지 않음). 다시 실행해도 안전.
-- 적는 값의 뜻: docs/DATA_FOR_STATORY.md 「보관한 까닭」
-- 되돌리기: ALTER TABLE public.articles DROP COLUMN IF EXISTS archive_reason;
-- ============================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.articles ADD COLUMN IF NOT EXISTS archive_reason text NULL;
COMMENT ON COLUMN public.articles.archive_reason IS
  'NEWS-ADDICT-9 why this row was moved to the archive tier (rule id). NULL = published, or archived before 2027-01-02.';

COMMIT;
