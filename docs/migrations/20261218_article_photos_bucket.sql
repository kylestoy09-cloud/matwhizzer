-- docs/migrations/20261218_article_photos_bucket.sql
--
-- Pictures for the 7 Things article (Kyle 2026-12-18: "i need the option to add a picture or pictures to the 7 things
-- article"), uploaded in the 7 Things Hub under any of the seven boxes. Public bucket: the article shows them.
-- Path: <boys|girls>/<date>-<random>.<ext>. Images only, 4 MB each (Vercel passes at most 4.5 MB per upload).
-- Run in the Supabase SQL editor.

INSERT INTO storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
VALUES ('article-photos', 'article-photos', true, ARRAY['image/jpeg', 'image/png', 'image/webp'], 4194304)
ON CONFLICT (id) DO NOTHING;

-- Verify
SELECT id, public, allowed_mime_types, file_size_limit FROM storage.buckets WHERE id = 'article-photos';

-- ROLLBACK (only once it's empty): DELETE FROM storage.buckets WHERE id = 'article-photos';
