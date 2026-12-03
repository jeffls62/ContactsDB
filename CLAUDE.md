# ContactsDB — project notes for Claude

A desktop contact list (contacts, a Type list, and a ZIP/state/county → sales rep table) for one user on
one PC. Public, MIT licensed. Business-specific notes about any one company's data are kept outside this
repository.

## Status (keep current)

- Contacts screen, Paste Signature (text and pictures, OCR), Copy to New Contact, phone format, address
  check (US Census), email export, types and territories, salespeople, settings, undo, backups, data
  folder chosen on first start and moved in Settings, doubtful values asked about on entry, Check Data,
  automatic updates from this repository's Releases, user guide (Help → User Guide).
- Import today: an Access export (`tools/modExportAll.bas`) with fixed table names (`Customer Contact
  List`, `Type`, `Sales Rep by County`). **Decided:** it is replaced by a general Excel/CSV import.

## Planned (next version)

- **Import from Excel/CSV** (File → Import Contacts…): choose .xlsx/.csv (and sheet); match columns,
  auto-matched from header variants, saved as a **preset**; preview with cleaning applied; import with a
  backup first, one Undo step, and a report. Types created if missing; salespeople's initials added.
- **Duplicates** (same email) go to a **holding table**: per contact keep existing / use imported / keep
  both / **merge** field by field; "apply to all remaining" for the simple choices; held rows stay until
  resolved.
- The Access importer is **removed**; its cleaning rules (ZIP leading zeros, phones, emails, invisible
  characters) become one shared cleaning module used by every import. Tests, demo and the user guide then
  load the made-up data through that module (today they go through the Access importer).
- Territories: import from Excel/CSV, add/delete a county by hand; with no territories, county/rep checks
  are skipped. Export all contacts and territories (CSV/Excel).
- **First start**: empty list / import from Excel or CSV / **try it with sample data** (made-up, labelled).
- Wording: the "from Access" county label becomes "imported". Keep the app id (`com.mci.contacts`) and the
  data folder name so existing installs keep their data.

## Ground rules

- **Never commit real data**: no exports, `.db` files, import reports, screenshots of real data, or real
  names/emails/phones/initials in code, tests or docs. Tests use `e2e/fixture.ts` (made up).
- **Builds are manual only**: `scripts/install/` (guide: `docs/BUILDING.md`) or the "Build installers"
  workflow, started by hand — always ask the owner first. Never add a push trigger. Commit or push only
  when the owner asks.
- Every data change goes through `undo.record(...)` in `src/core/api.ts` (one action = one undo step).
- Rules live only in `src/core/`; screens never clean or compute data themselves.
- **User guide** (`docs/user-guide/`, Information Mapping, built to `docs/Contacts-User-Guide.pdf`/`.docx`,
  shipped as Help → User Guide): after changing a screen or a task, update `content.py` and run
  `npm run user-guide` (set the version first); commit the screenshots and both files.
- Dates are `YYYY-MM-DD` text. ZIPs and extensions are text. Phones are stored formatted (`phone.ts`).
- No API keys in the code. Address lookups use the US Census geocoder (no key).
- The owner prefers plain explanations and checking against real data before claiming something works.

## Architecture

- `src/core/` — all logic, no UI: `schema.ts`, `contacts.ts` (edit, copy, company match, the two dates),
  `signature.ts`, `ocr.ts` (tesseract.js, English data shipped, unpacked from app.asar), `phone.ts`,
  `address.ts` (Census reply → county/rep), `validate.ts` (typing asks first, saved problems are outlined,
  Check Data lists them all), `territories.ts`, `salespeople.ts`, `types.ts`, `exportEmails.ts`,
  `settings.ts`, `undo.ts`, `backup.ts`, `db.ts`, `dataFolder.ts`, `import/`. `api.ts` is the single API surface.
- `src/main/updates.ts` — automatic updates (electron-updater) from this repository's Releases.
  `build.publish` in package.json names it; the install scripts' `-Publish`/`--publish` and
  `scripts/ci/release.sh` upload there (`test/updates-config.test.ts` keeps them in step). Windows and
  AppImage install themselves; .deb/Arch/.rpm are told. The workflow uses its own token.
- `src/main/` — Electron main process: IPC, menus, import, backup/restore, About.
- `src/renderer/` — React screens: Contacts (+ SignatureDialog), Email Export, Check Data, Types & Territories, Settings.
- `src/ui-shared/` — API client (IPC in the app, HTTP from the browser test server) and data-change events.
- Browser test server: `CONTACTS_DB=<file> npx vite` serves the API at `/__contacts_api/<method>`
  (`vite.devApi.mts`); `CONTACTS_FAKE_CENSUS=1` answers address lookups from a made-up reply.

## Testing

- `npm test` (unit), `npm run typecheck`, `npm run e2e` (browser checks; each check gets fresh data and
  its own server). Use the browser server and the fake Census reply where Electron or the Census service
  is unavailable.
