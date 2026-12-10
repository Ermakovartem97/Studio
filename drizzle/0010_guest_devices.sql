CREATE TABLE studio_guest_device_links (
  token_hash TEXT PRIMARY KEY NOT NULL,
  source_session_hash TEXT NOT NULL UNIQUE,
  studio_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX studio_guest_device_links_expiry ON studio_guest_device_links (expires_at);
