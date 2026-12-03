CREATE TABLE class_clock (id INTEGER PRIMARY KEY CHECK (id = 1), rev INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE class_entries (kind TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (kind,id));
--> statement-breakpoint
CREATE TABLE student_identity (student_id TEXT PRIMARY KEY NOT NULL, phone TEXT UNIQUE NOT NULL, epoch TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE trusted_devices (token TEXT PRIMARY KEY NOT NULL, student_id TEXT NOT NULL, epoch TEXT NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE class_sessions (token TEXT PRIMARY KEY NOT NULL, role TEXT NOT NULL, student_id TEXT, epoch TEXT, device TEXT, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE login_limits (id TEXT PRIMARY KEY NOT NULL, count INTEGER NOT NULL, until_ms INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX session_expiry ON class_sessions(expires);
--> statement-breakpoint
CREATE INDEX device_expiry ON trusted_devices(expires);
--> statement-breakpoint
CREATE INDEX limit_expiry ON login_limits(until_ms);
