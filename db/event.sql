-- Independent event workflow. Legacy exploration records are untouched.
CREATE TABLE IF NOT EXISTS jw_event (
 mode text PRIMARY KEY CHECK(mode IN ('field','demo','practice')),
 phase text NOT NULL DEFAULT 'lobby' CHECK(phase IN ('lobby','drawn','play','reveal','vote','results')),
 deadline timestamptz, tiebreak jsonb, announcement text NOT NULL DEFAULT '', updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO jw_event(mode) VALUES ('field'),('demo'),('practice') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS jw_group (
 mode text NOT NULL REFERENCES jw_event(mode), number integer NOT NULL CHECK(number>0),
 theme integer NOT NULL CHECK(theme>=0), done text[] NOT NULL DEFAULT '{}',
 photo text, fourcut_photo text, fourcut_shared boolean NOT NULL DEFAULT false, result text, result_kind text CHECK(result_kind IN ('ai','manual','original','sample')),
 ai_consent boolean NOT NULL DEFAULT false, shared boolean NOT NULL DEFAULT false,
 team_share boolean NOT NULL DEFAULT false, download_allowed boolean NOT NULL DEFAULT false,
 approved boolean NOT NULL DEFAULT false, generation text NOT NULL DEFAULT 'none' CHECK(generation IN ('none','running','ready','failed')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 2), started_at timestamptz,
 PRIMARY KEY(mode,number)
);
CREATE TABLE IF NOT EXISTS jw_person (
 id uuid PRIMARY KEY, mode text NOT NULL REFERENCES jw_event(mode),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 30), token_hash text NOT NULL CHECK(length(token_hash)=64),
 number integer, voted_for integer, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(mode,name), FOREIGN KEY(mode,number) REFERENCES jw_group(mode,number),
 FOREIGN KEY(mode,voted_for) REFERENCES jw_group(mode,number),
 CHECK(voted_for IS NULL OR voted_for<>number)
);
GRANT SELECT,INSERT,UPDATE ON jw_event,jw_group,jw_person TO jade_app;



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
