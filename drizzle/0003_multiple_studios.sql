CREATE TABLE IF NOT EXISTS studios (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  creator_email TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  hidden_modules TEXT NOT NULL DEFAULT '[]'
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS studio_members (
  studio_id TEXT NOT NULL REFERENCES studios(id),
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'member', 'viewer')),
  PRIMARY KEY (studio_id, email)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS studio_members_by_email ON studio_members(email);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS studio_workspaces (
  studio_id TEXT PRIMARY KEY NOT NULL REFERENCES studios(id),
  revision INTEGER NOT NULL,
  payload TEXT NOT NULL
);
--> statement-breakpoint
INSERT OR IGNORE INTO studios (id, name, archived, hidden_modules)
  SELECT 'main', 'Моя студия', archived, hidden_modules FROM studio_settings WHERE id = 1;
--> statement-breakpoint
INSERT OR IGNORE INTO studio_members (studio_id, email, role)
  SELECT 'main', email, role FROM studio_access;
--> statement-breakpoint
INSERT OR IGNORE INTO studio_workspaces (studio_id, revision, payload)
  SELECT 'main', revision, payload FROM workspace WHERE id = 1;
