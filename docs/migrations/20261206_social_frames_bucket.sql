-- docs/migrations/20261206_social_frames_bucket.sql
--
-- Photo frames for the Articles → Photo Frames tool (Kyle 2026-12-06: "a tool where we can import images, and the tool
-- places them inside frames i have and will be creating ... put headlines on the image ... download only"). Kyle uploads
-- each frame (a PNG with a see-through opening for the photo) on that page; the tool draws the photo behind it. Public
-- bucket so the browser can draw the frames; the photos themselves never leave the device. PNG only, 10 MB each.
-- Run in the Supabase SQL editor.

INSERT INTO storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
VALUES ('social-frames', 'social-frames', true, ARRAY['image/png'], 10485760)
ON CONFLICT (id) DO NOTHING;

-- Verify
SELECT id, public, allowed_mime_types, file_size_limit FROM storage.buckets WHERE id = 'social-frames';

-- ROLLBACK (only once it's empty): DELETE FROM storage.buckets WHERE id = 'social-frames';
