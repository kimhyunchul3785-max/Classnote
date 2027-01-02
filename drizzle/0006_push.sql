CREATE TABLE class_push_devices (
  token TEXT PRIMARY KEY NOT NULL,
  platform TEXT NOT NULL,
  session TEXT NOT NULL,
  seen INTEGER NOT NULL
);
