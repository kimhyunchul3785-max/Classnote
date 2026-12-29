CREATE TABLE class_scans (
  assignment_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  page INTEGER NOT NULL,
  photo TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (assignment_id, student_id, page)
);
--> statement-breakpoint
CREATE INDEX class_scans_created ON class_scans(created);
--> statement-breakpoint
CREATE TABLE class_scan_usage (
  student_id TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (student_id, day)
);
