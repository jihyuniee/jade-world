-- Additive migration: existing AI photos and points remain unchanged.
ALTER TABLE jw_group ADD COLUMN IF NOT EXISTS fourcut_photo text;
