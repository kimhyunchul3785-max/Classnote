CREATE TABLE class_messages (
  id TEXT PRIMARY KEY NOT NULL,
  student_id TEXT NOT NULL,
  sender TEXT NOT NULL CHECK (sender IN ('student','teacher')),
  body TEXT NOT NULL,
  created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX class_messages_thread ON class_messages(student_id, created);
--> statement-breakpoint
CREATE TABLE class_message_reads (
  student_id TEXT NOT NULL,
  reader TEXT NOT NULL CHECK (reader IN ('student','teacher')),
  read_until INTEGER NOT NULL,
  PRIMARY KEY (student_id, reader)
);
