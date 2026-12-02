-- The firm signs in. One owner account is created on boot from
-- CLERKBOX_ADMIN_EMAIL and CLERKBOX_ADMIN_PASSWORD; passwords are argon2id.
CREATE TABLE firm_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX firm_users_email_idx ON firm_users (lower(email));

-- A signed-in browser. Only the SHA-256 of the cookie's token is stored.
CREATE TABLE firm_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES firm_users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX firm_sessions_user_idx ON firm_sessions (user_id);

-- Share links now expire. NULL means "until turned off", which is what every
-- link made before this migration keeps.
ALTER TABLE client_shares ADD COLUMN expires_at TIMESTAMPTZ;
