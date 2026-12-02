-- The smart vault: each client gets a request list (checklist), documents
-- carry the name the firm chose and whether they are ready for the client,
-- and the firm can share the client's vault with one revocable link.

-- The name the firm keeps for a file. NULL shows the original name, with the
-- name Clerkbox suggests beside it.
ALTER TABLE documents ADD COLUMN display_name TEXT;

-- The firm marked this file ready for the client to download from a share.
ALTER TABLE documents ADD COLUMN ready_for_client BOOLEAN NOT NULL DEFAULT false;

-- What the firm asks this client for. doc_type is a record type such as
-- "W-2" or "Bank statement"; status is worked out from the documents.
CREATE TABLE checklist_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    doc_type TEXT NOT NULL,
    position INT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX checklist_items_client_idx ON checklist_items (client_id, position);

-- One link per share. Only a SHA-256 of the token is stored, so the database
-- alone cannot open a share; revoked_at closes it for good.
CREATE TABLE client_shares (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at TIMESTAMPTZ,
    last_opened_at TIMESTAMPTZ
);

CREATE INDEX client_shares_client_idx ON client_shares (client_id, created_at DESC);
