-- content_sha256 lets an upload notice a file the client already sent.
-- previous keeps what Clerkbox decided before a preparer moved the file, so the
-- file panel can say where it was and put it back long after Undo is gone.
ALTER TABLE documents ADD COLUMN content_sha256 TEXT;
ALTER TABLE documents ADD COLUMN previous JSONB;

CREATE INDEX documents_hash_idx ON documents (client_id, content_sha256);
