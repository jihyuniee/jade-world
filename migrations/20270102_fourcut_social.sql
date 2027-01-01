ALTER TABLE jw_group ADD COLUMN IF NOT EXISTS fourcut_shared boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS jw_fourcut_like (
 mode text NOT NULL, number integer NOT NULL, person_id uuid NOT NULL REFERENCES jw_person(id) ON DELETE CASCADE,
 PRIMARY KEY(mode,number,person_id), FOREIGN KEY(mode,number) REFERENCES jw_group(mode,number) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS jw_fourcut_comment (
 id uuid PRIMARY KEY, mode text NOT NULL, number integer NOT NULL, person_id uuid NOT NULL REFERENCES jw_person(id) ON DELETE CASCADE,
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 200), created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(mode,number) REFERENCES jw_group(mode,number) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS jw_fourcut_comment_group_idx ON jw_fourcut_comment(mode,number,created_at);
GRANT SELECT,INSERT,UPDATE,DELETE ON jw_fourcut_like,jw_fourcut_comment TO jade_app;
