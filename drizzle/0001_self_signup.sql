CREATE TABLE device_enrollments (
  id TEXT PRIMARY KEY NOT NULL,
  proof TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  name TEXT NOT NULL,
  phrase TEXT NOT NULL,
  student_id TEXT,
  epoch TEXT,
  method TEXT NOT NULL CHECK (method IN ('teacher','sms')),
  status TEXT NOT NULL CHECK (status IN ('pending','sending','sms','verified','approved','denied','consumed')),
  verification_sid TEXT,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  CHECK ((student_id IS NULL) = (epoch IS NULL))
);
--> statement-breakpoint
CREATE INDEX device_enrollments_pending ON device_enrollments(status, expires);
--> statement-breakpoint
CREATE INDEX device_enrollments_phone ON device_enrollments(phone, student_id);
