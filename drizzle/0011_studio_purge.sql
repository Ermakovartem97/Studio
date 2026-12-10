CREATE TABLE studio_deleted_ids (
  id TEXT PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER studio_purge BEFORE DELETE ON studios
BEGIN
  INSERT INTO studio_deleted_ids (id) VALUES (OLD.id);
  DELETE FROM studio_guest_device_links WHERE studio_id = OLD.id;
  DELETE FROM studio_invitations WHERE studio_id = OLD.id;
  DELETE FROM studio_members WHERE studio_id = OLD.id;
  DELETE FROM studio_workspaces WHERE studio_id = OLD.id;
  DELETE FROM workspace WHERE OLD.id = 'main' AND id = 1;
  DELETE FROM studio_access WHERE OLD.id = 'main';
  DELETE FROM studio_settings WHERE OLD.id = 'main' AND id = 1;
END;
