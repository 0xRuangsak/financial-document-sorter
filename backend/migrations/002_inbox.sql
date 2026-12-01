-- Files now arrive in an inbox (folder_slug = 'inbox', classifier = 'pending')
-- and are filed when the preparer sorts. sorted_at orders the folders by the
-- moment a file was filed, so a fresh sort shows up at the top.
ALTER TABLE documents ADD COLUMN sorted_at TIMESTAMPTZ;

UPDATE documents SET sorted_at = created_at WHERE folder_slug <> 'inbox';

CREATE INDEX documents_inbox_idx ON documents (client_id) WHERE folder_slug = 'inbox';
