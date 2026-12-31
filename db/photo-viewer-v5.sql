-- Default false preserves the existing photo-sharing agreement for older records.
ALTER TABLE jw_group ADD COLUMN IF NOT EXISTS team_share boolean NOT NULL DEFAULT false;
ALTER TABLE jw_group ADD COLUMN IF NOT EXISTS download_allowed boolean NOT NULL DEFAULT false;
