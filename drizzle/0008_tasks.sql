CREATE TABLE class_files (
  id TEXT NOT NULL,
  part INTEGER NOT NULL,
  data TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (id, part)
);
--> statement-breakpoint
CREATE TABLE class_word_lists (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  words TEXT NOT NULL,
  updated INTEGER NOT NULL
);
