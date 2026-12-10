CREATE TABLE IF NOT EXISTS studio_access (
  email TEXT PRIMARY KEY NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'member', 'viewer'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS studio_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  archived INTEGER NOT NULL DEFAULT 0,
  hidden_modules TEXT NOT NULL DEFAULT '[]'
);
--> statement-breakpoint
INSERT OR IGNORE INTO studio_settings (id) VALUES (1);
