CREATE TABLE IF NOT EXISTS emails (
  id           TEXT PRIMARY KEY,
  address      TEXT NOT NULL,
  from_addr    TEXT NOT NULL,
  from_name    TEXT NOT NULL DEFAULT '',
  subject      TEXT NOT NULL DEFAULT '',
  preview      TEXT NOT NULL DEFAULT '',
  code         TEXT,
  size         INTEGER NOT NULL DEFAULT 0,
  attachments  INTEGER NOT NULL DEFAULT 0,
  is_read      INTEGER NOT NULL DEFAULT 0,
  received_at  INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_emails_address ON emails(address, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_emails_expires ON emails(expires_at);
