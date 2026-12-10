CREATE TABLE studio_invitations (
  id TEXT PRIMARY KEY NOT NULL,
  studio_id TEXT NOT NULL REFERENCES studios(id),
  issuer_email TEXT NOT NULL,
  github_id TEXT,
  github_login TEXT,
  token_hash TEXT UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('admin','member','viewer')),
  expires_at INTEGER NOT NULL,
  accepted_email TEXT,
  revoked INTEGER NOT NULL DEFAULT 0,
  CHECK ((github_id IS NOT NULL AND token_hash IS NULL) OR
         (github_id IS NULL AND token_hash IS NOT NULL AND role <> 'admin'))
);
--> statement-breakpoint
CREATE INDEX studio_invitations_recipient ON studio_invitations (github_id, expires_at);
--> statement-breakpoint
CREATE INDEX studio_invitations_studio ON studio_invitations (studio_id, expires_at);
--> statement-breakpoint
CREATE TRIGGER studio_invitation_accept AFTER UPDATE OF accepted_email ON studio_invitations
WHEN OLD.accepted_email IS NULL AND NEW.accepted_email IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO studio_members (studio_id,email,role)
  VALUES (NEW.studio_id,NEW.accepted_email,NEW.role);
END;
