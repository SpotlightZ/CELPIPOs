PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS owner(
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, salt BLOB NOT NULL, digest BLOB NOT NULL,
 singleton INTEGER UNIQUE DEFAULT 1 CHECK(singleton=1));
CREATE TABLE IF NOT EXISTS sessions(
 token_hash TEXT PRIMARY KEY, user_id TEXT REFERENCES owner(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS records(
 rev INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL REFERENCES owner(id) ON DELETE CASCADE,
 kind TEXT NOT NULL, id TEXT NOT NULL, client_id TEXT NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER,
 data TEXT NOT NULL CHECK(json_valid(data)), UNIQUE(user_id,kind,id),
 CHECK(kind!='scores' OR (json_extract(data,'$.type') IS NOT NULL AND json_extract(data,'$.type') IN ('practice','mock','official'))));
CREATE UNIQUE INDEX IF NOT EXISTS version_number ON records(user_id,json_extract(data,'$.attempt'),json_extract(data,'$.number')) WHERE kind='versions';
CREATE INDEX IF NOT EXISTS sync_cursor ON records(user_id,rev);
CREATE INDEX IF NOT EXISTS day_index ON records(user_id,kind,json_extract(data,'$.date'));
CREATE INDEX IF NOT EXISTS next_review ON records(user_id,json_extract(data,'$.next')) WHERE kind='mistakes';
CREATE TRIGGER IF NOT EXISTS keep_evidence BEFORE UPDATE ON records WHEN OLD.kind IN ('versions','speaking','scores','targets','feedback','uses')
BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER IF NOT EXISTS keep_evidence_delete BEFORE DELETE ON records WHEN OLD.kind IN ('versions','speaking','scores','targets','feedback','uses') AND EXISTS(SELECT 1 FROM owner WHERE id=OLD.user_id)
BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TABLE IF NOT EXISTS objects(
 user_id TEXT REFERENCES owner(id) ON DELETE CASCADE, id TEXT NOT NULL, mime TEXT NOT NULL, bytes INTEGER NOT NULL,
 PRIMARY KEY(user_id,id));
PRAGMA user_version=1;
