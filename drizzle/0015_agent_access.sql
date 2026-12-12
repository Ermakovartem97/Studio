ALTER TABLE studio_agents ADD COLUMN owner_email TEXT;
--> statement-breakpoint
ALTER TABLE studio_agents ADD COLUMN personal_model TEXT;
--> statement-breakpoint
ALTER TABLE studio_agents ADD COLUMN audience TEXT;
--> statement-breakpoint
CREATE INDEX studio_agent_owners ON studio_agents(studio_id,owner_email);
--> statement-breakpoint
CREATE TRIGGER pause_departed_agents AFTER DELETE ON studio_members
BEGIN
  UPDATE studio_agents SET enabled=0, revision=revision+1
    WHERE studio_id=OLD.studio_id AND owner_email=OLD.email;
END;
--> statement-breakpoint
CREATE TRIGGER pause_viewer_agents AFTER UPDATE OF role ON studio_members WHEN NEW.role='viewer'
BEGIN
  UPDATE studio_agents SET enabled=0, revision=revision+1
    WHERE studio_id=NEW.studio_id AND owner_email=NEW.email;
END;
