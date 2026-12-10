ALTER TABLE studio_auth_accounts ADD COLUMN github_id TEXT;
--> statement-breakpoint
CREATE TABLE studio_email_challenges (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL,
  source TEXT NOT NULL,
  proof TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX studio_email_challenges_created ON studio_email_challenges (created_at);
--> statement-breakpoint
CREATE INDEX studio_email_challenges_email ON studio_email_challenges (email, created_at);
--> statement-breakpoint
CREATE INDEX studio_email_challenges_source ON studio_email_challenges (source, created_at);
