-- Existing demo and field records are retained. A fresh, isolated practice room.
ALTER TABLE jw_event ADD COLUMN IF NOT EXISTS tiebreak jsonb;
ALTER TABLE jw_event ADD CONSTRAINT jw_event_mode_v3_check CHECK (mode IN ('field','demo','practice'));
ALTER TABLE jw_event DROP CONSTRAINT jw_event_mode_check;
INSERT INTO jw_event(mode) VALUES ('practice') ON CONFLICT DO NOTHING;
