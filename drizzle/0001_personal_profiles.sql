CREATE TABLE IF NOT EXISTS personal_profiles (
  user_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL,
  payload TEXT NOT NULL
);
