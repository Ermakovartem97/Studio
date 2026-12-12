CREATE TABLE studio_agents (
  studio_id TEXT NOT NULL REFERENCES studios(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  name TEXT NOT NULL,
  persona TEXT NOT NULL,
  connection TEXT NOT NULL,
  managers_only INTEGER NOT NULL,
  enabled INTEGER NOT NULL,
  daily INTEGER NOT NULL DEFAULT 0,
  last_day TEXT,
  report TEXT,
  PRIMARY KEY (studio_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX studio_daily_agent ON studio_agents(studio_id) WHERE daily=1;
