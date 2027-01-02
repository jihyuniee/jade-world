-- Privileges that earlier scripts left out. Changes no data; safe to run again.
GRANT SELECT,INSERT,UPDATE ON jw_expected_roster TO jade_app;
GRANT SELECT,UPDATE ON jade_settings TO jade_app;
GRANT SELECT,INSERT,UPDATE ON jade_teams,jade_photos TO jade_app;
