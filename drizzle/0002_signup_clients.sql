CREATE TABLE class_signup_clients (
  proof TEXT PRIMARY KEY NOT NULL,
  phone TEXT NOT NULL,
  created INTEGER NOT NULL,
  device_expires INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0,1)),
  linked_student_id TEXT
);
--> statement-breakpoint
ALTER TABLE device_enrollments ADD COLUMN signup_proof TEXT;
