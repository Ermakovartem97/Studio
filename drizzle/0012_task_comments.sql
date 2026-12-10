CREATE TABLE studio_task_comments (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  studio_id TEXT NOT NULL REFERENCES studios(id),
  task_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  client_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (studio_id, task_id, author_id, client_id)
);
--> statement-breakpoint
CREATE INDEX studio_task_comments_by_task ON studio_task_comments (studio_id, task_id, sequence);
--> statement-breakpoint
CREATE TRIGGER studio_task_comments_remove_deleted_tasks AFTER UPDATE OF payload ON studio_workspaces
WHEN json_extract(OLD.payload, '$.tasks') IS NOT json_extract(NEW.payload, '$.tasks')
BEGIN
  DELETE FROM studio_task_comments WHERE studio_id = NEW.studio_id
    AND task_id NOT IN (SELECT json_extract(NEW.payload, task.fullkey || '.id')
      FROM json_each(NEW.payload, '$.tasks') task WHERE json_extract(NEW.payload, task.fullkey || '.id') IS NOT NULL);
END;
--> statement-breakpoint
CREATE TRIGGER studio_task_comments_remove_workspace AFTER DELETE ON studio_workspaces
BEGIN
  DELETE FROM studio_task_comments WHERE studio_id = OLD.studio_id;
END;
