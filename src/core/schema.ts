// Database schema, applied as numbered migrations (PRAGMA user_version tracks which ran).
//
// Differences from the Access version:
// - ZIP codes and phone extensions are text, so leading zeros survive ("02134").
// - Phone numbers are stored in one format (settings: phone_format), whatever way they were typed.
// - Types are a list per contact (contact_types) instead of three fixed columns.
// - Two dates (both start from "Create/Valid Date" in Access):
//   email_changed: when the email address last changed (set automatically; can be set by hand). The
//   email export picks contacts by this date.
//   last_changed: when anything on the contact last changed (set automatically).
// - opt_out_date records when someone asked to be left off email blasts.
// - Dates are 'YYYY-MM-DD' text.

export const MIGRATIONS: string[] = [
  /* 1: initial schema */ `
  CREATE TABLE app_meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE types (
    id   INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0
  );

  -- Which salesperson covers which county (from "Sales Rep by County" in Access).
  CREATE TABLE territories (
    id        INTEGER PRIMARY KEY,
    zip       TEXT NOT NULL DEFAULT '',
    state     TEXT NOT NULL,
    county    TEXT NOT NULL,   -- as typed in Access, e.g. ADAMS
    sales_rep TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX territories_zip ON territories(zip);
  CREATE INDEX territories_county ON territories(state, county COLLATE NOCASE);

  CREATE TABLE contacts (
    id                INTEGER PRIMARY KEY,
    email_changed     TEXT,              -- email address last changed (Access: Create/Valid Date)
    last_changed      TEXT,              -- anything last changed (Access: Create/Valid Date)
    company           TEXT NOT NULL DEFAULT '',
    name              TEXT NOT NULL DEFAULT '',   -- full name as shown, e.g. "Tobin R. Vale"
    first_name        TEXT NOT NULL DEFAULT '',
    last_name         TEXT NOT NULL DEFAULT '',
    title             TEXT NOT NULL DEFAULT '',
    website           TEXT NOT NULL DEFAULT '',
    email             TEXT NOT NULL DEFAULT '',
    cell_phone        TEXT NOT NULL DEFAULT '',
    office_phone      TEXT NOT NULL DEFAULT '',
    office_ext        TEXT NOT NULL DEFAULT '',
    other_phone       TEXT NOT NULL DEFAULT '',
    street            TEXT NOT NULL DEFAULT '',
    city              TEXT NOT NULL DEFAULT '',
    state             TEXT NOT NULL DEFAULT '',
    zip               TEXT NOT NULL DEFAULT '',
    county            TEXT NOT NULL DEFAULT '',
    county_source     TEXT NOT NULL DEFAULT '',   -- '', 'access', 'census', 'zip', 'manual'
    sales_rep         TEXT NOT NULL DEFAULT '',
    marketing_opt_out INTEGER NOT NULL DEFAULT 0,
    opt_out_date      TEXT,
    notes             TEXT NOT NULL DEFAULT '',
    created_at        TEXT NOT NULL DEFAULT (date('now', 'localtime'))
  );
  CREATE INDEX contacts_company ON contacts(company COLLATE NOCASE);
  CREATE INDEX contacts_email_changed ON contacts(email_changed);

  CREATE TABLE contact_types (
    contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    type_id    INTEGER NOT NULL REFERENCES types(id) ON DELETE CASCADE,
    PRIMARY KEY (contact_id, type_id)
  );
  `,

  /* 2: salespeople list: initials and active. No names are kept.
        Contacts and territories keep the initials as text, as before. */ `
  CREATE TABLE salespeople (
    initials TEXT PRIMARY KEY,         -- e.g. MNO (what contacts and territories store)
    active   INTEGER NOT NULL DEFAULT 1
  );
  INSERT OR IGNORE INTO salespeople(initials)
    SELECT DISTINCT upper(trim(sales_rep)) FROM territories WHERE trim(sales_rep) NOT IN ('', '---')
    UNION SELECT DISTINCT upper(trim(sales_rep)) FROM contacts WHERE trim(sales_rep) NOT IN ('', '---');
  UPDATE contacts SET sales_rep = '' WHERE trim(sales_rep) = '---';
  `,
];

/** Tables whose changes can be undone. */
export const DATA_TABLES = ['settings', 'types', 'salespeople', 'territories', 'contacts', 'contact_types'] as const;
