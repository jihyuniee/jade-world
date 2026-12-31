-- Private invitation digest and editable team plan (no participant data in source).
ALTER TABLE jw_event ADD COLUMN IF NOT EXISTS invite_hash text;
ALTER TABLE jw_expected_roster ADD COLUMN IF NOT EXISTS team_number integer CHECK (team_number BETWEEN 1 AND 100);
ALTER TABLE jw_expected_roster ADD COLUMN IF NOT EXISTS is_captain boolean NOT NULL DEFAULT false;
ALTER TABLE jw_expected_roster ADD COLUMN IF NOT EXISTS included boolean NOT NULL DEFAULT true;
