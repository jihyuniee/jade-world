-- The event roster is populated privately; do not store participant names in git.
CREATE TABLE IF NOT EXISTS jw_expected_roster (
  mode text NOT NULL REFERENCES jw_event(mode),
  name text NOT NULL,
  sort_order integer NOT NULL,
  PRIMARY KEY (mode, name)
);
