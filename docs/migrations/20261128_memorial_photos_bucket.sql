-- docs/migrations/20261128_memorial_photos_bucket.sql
--
-- Photos of the people memorial tournaments honor (Kyle 2026-11-28: "i can add a picture and little write up about
-- each"), uploaded on the admin Memorials page (/admin/{side}/memorials). Public bucket: the tournament page shows them.
-- Path: <boys|girls>/<first edition id>-<random>.<ext>. Images only, 5 MB each. Run in the Supabase SQL editor.

INSERT INTO storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
VALUES ('memorial-photos', 'memorial-photos', true, ARRAY['image/jpeg', 'image/png', 'image/webp'], 5242880)
ON CONFLICT (id) DO NOTHING;

-- Verify
SELECT id, public, allowed_mime_types, file_size_limit FROM storage.buckets WHERE id = 'memorial-photos';

-- ROLLBACK (only once it's empty): DELETE FROM storage.buckets WHERE id = 'memorial-photos';
