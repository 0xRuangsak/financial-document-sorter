-- Trigram similarity lets search forgive a typo ("sisco" still finds the
-- Sysco invoice). It is only used when an exact word-by-word search finds
-- nothing, so ordinary searches stay exact.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
