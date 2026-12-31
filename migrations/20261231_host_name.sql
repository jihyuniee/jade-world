-- Organizer display name is set privately for the authorized event.
ALTER TABLE jw_event ADD COLUMN IF NOT EXISTS host_name text;
