ALTER TABLE studio_workspaces ADD COLUMN change_info TEXT;
--> statement-breakpoint
CREATE TABLE studio_history (
  studio_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  payload TEXT NOT NULL,
  change_info TEXT,
  backup_day TEXT,
  PRIMARY KEY (studio_id, revision)
);
--> statement-breakpoint
CREATE TABLE studio_removed_comments AS SELECT *, 0 AS removed_at FROM studio_task_comments WHERE 0;
--> statement-breakpoint
CREATE INDEX removed_comments_by_studio ON studio_removed_comments(studio_id, removed_at);
--> statement-breakpoint
CREATE TRIGGER studio_save_previous BEFORE UPDATE OF payload ON studio_workspaces
BEGIN
  -- Keep the state before the first change of each active UTC day.
  INSERT INTO studio_history VALUES (OLD.studio_id, OLD.revision, OLD.payload, OLD.change_info,
    CASE WHEN NOT EXISTS (SELECT 1 FROM studio_history WHERE studio_id=OLD.studio_id AND backup_day=date('now'))
      THEN date('now') END);
  DELETE FROM studio_history WHERE studio_id=OLD.studio_id AND revision < NEW.revision-20
    AND revision NOT IN (SELECT revision FROM studio_history
      WHERE studio_id=OLD.studio_id AND backup_day IS NOT NULL ORDER BY revision DESC LIMIT 7);
  DELETE FROM studio_removed_comments WHERE studio_id=OLD.studio_id AND removed_at <
    (SELECT min(revision) FROM studio_history WHERE studio_id=OLD.studio_id);
END;
--> statement-breakpoint
CREATE TRIGGER studio_keep_discussion BEFORE DELETE ON studio_task_comments
WHEN EXISTS (SELECT 1 FROM studio_workspaces WHERE studio_id=OLD.studio_id)
BEGIN
  INSERT INTO studio_removed_comments
    SELECT c.*, w.revision-1 FROM studio_task_comments c JOIN studio_workspaces w USING(studio_id)
    WHERE c.sequence=OLD.sequence;
END;
--> statement-breakpoint
CREATE TRIGGER studio_restore_discussion AFTER UPDATE OF payload ON studio_workspaces
WHEN json_extract(NEW.change_info,'$.restored') IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO studio_task_comments
    SELECT sequence, studio_id, task_id, author_id, author_name, client_id, body, created_at
    FROM studio_removed_comments WHERE studio_id=NEW.studio_id
    AND task_id IN (SELECT json_extract(value,'$.id') FROM json_each(NEW.payload,'$.tasks'));
  DELETE FROM studio_removed_comments WHERE studio_id=NEW.studio_id
    AND sequence IN (SELECT sequence FROM studio_task_comments WHERE studio_id=NEW.studio_id);
END;
--> statement-breakpoint
CREATE TRIGGER studio_clear_history AFTER DELETE ON studio_workspaces
BEGIN
  DELETE FROM studio_history WHERE studio_id=OLD.studio_id;
  DELETE FROM studio_removed_comments WHERE studio_id=OLD.studio_id;
END;
--> statement-breakpoint
CREATE TABLE studio_ai_usage (
  studio_id TEXT PRIMARY KEY REFERENCES studios(id) ON DELETE CASCADE,
  hour INTEGER NOT NULL,
  requests INTEGER NOT NULL
);
