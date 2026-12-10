CREATE TABLE studio_auth_accounts (
  email TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE studio_auth_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX studio_auth_sessions_expiry ON studio_auth_sessions (expires_at);
