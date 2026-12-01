CREATE TABLE clients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    preparer TEXT NOT NULL,
    tax_year INT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    folder_slug TEXT NOT NULL,
    filename TEXT NOT NULL,
    mime TEXT NOT NULL,
    byte_size BIGINT NOT NULL,
    storage_path TEXT NOT NULL,
    text_content TEXT NOT NULL DEFAULT '',
    vendor TEXT,
    amount_cents BIGINT,
    doc_date DATE,
    confidence REAL NOT NULL,
    classifier TEXT NOT NULL,
    rule_id UUID,
    rule_name TEXT,
    detail TEXT,
    needs_review BOOLEAN NOT NULL DEFAULT false,
    belongs_noul REAL,
    model TEXT,
    probabilities JSONB,
    origin TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX documents_client_idx ON documents (client_id, created_at DESC);

CREATE TABLE rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID REFERENCES clients(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    field TEXT NOT NULL,
    operator TEXT NOT NULL,
    pattern TEXT NOT NULL,
    folder_slug TEXT NOT NULL,
    priority INT NOT NULL,
    saved_search BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX rules_priority_idx ON rules (priority DESC);
