-- Emails left on the landing page by accounting offices that want to join
-- the pilot. Nothing else is kept: no name, no tracking.
CREATE TABLE signups (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'landing',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX signups_email_idx ON signups (lower(email));
