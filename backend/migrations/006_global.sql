-- Clerkbox works for practices in the US, UK, Canada and Australia. A client's
-- country sets the default currency of its documents and how an ambiguous
-- date such as 04/05/2025 is read (day first in the UK and Australia).
ALTER TABLE clients ADD COLUMN country TEXT NOT NULL DEFAULT 'US';

-- The currency each document is in: from a marker in its text (£, C$, A$,
-- GBP …) or, when the text only says "$", the client's own currency.
ALTER TABLE documents ADD COLUMN currency TEXT;

-- Which plan an early-access sign-up picked on the landing page, if any.
ALTER TABLE signups ADD COLUMN plan TEXT;
