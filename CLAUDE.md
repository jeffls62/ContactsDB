# ContactsDB — project notes for Claude

A desktop contact list (contacts, a Type list, and a ZIP/state/county → sales rep table) for one user on
one PC. Public, MIT licensed. Business-specific notes about any one company's data are kept outside this
repository.

## Status (keep current)

- Contacts screen, Paste Signature (text and pictures, OCR), Copy to New Contact, phone format, address
  check (US Census), email export, types and territories, salespeople, settings, undo, backups, data
  folder chosen on first start and moved in Settings, doubtful values asked about on entry, Check Data,
  automatic updates from this repository's Releases, user guide (Help → User Guide).
- **0.2.0 (branch `0.2.0-wip`)** — core, API, desktop menus, renderer, unit tests (88) and e2e checks are done:
  Excel/CSV import with presets and preview (`src/core/import/`, wizard in `src/renderer/dialogs/ImportDialog.tsx`),
  shared cleaning (`src/core/clean.ts`), held duplicates and field-by-field merge (`DuplicatesDialog.tsx`),
  distribution lists (`src/core/lists.ts`, tab `'dlists'` = `DistributionListsScreen.tsx`, Lists field and
  opt-out warnings on the contact screen, Contacts multi-select → Add to List, Email Export list filter),
  territory import / add / delete county, export of all contacts/territories (`ExportDialog.tsx`), sample
  data through the import (`src/core/sample.ts`), first-start dialog. The Access importer is gone.
  **Sales reps and territories are optional** (setting `sales_territories`, Settings switch; `useSettings()`
  in the renderer). When off: no Sales Rep field, rep filter, Salespeople / Sales Rep by County panels (tab
  "Types"), no county/rep checks; County and Check Address stay. Salespeople have a name and email;
  `repLabel()` gives "KLM – Kim Lee". Dialogs are opened by `openDialog()` in `App.tsx` (File menu via
  `window.contactsApp.onMenu`, and buttons in Settings → Data, which is also how the browser checks open them).
  User guide rebuilt for all of it (version 1.0.0, set by the owner; not yet released).
- **After 1.0.0 (branch `claude/vigilant-lovelace-6m3gyd`, not yet released):** built-in Google Contacts / Outlook import presets with auto-detection (`BUILTIN_PRESETS` in `src/core/import/columns.ts`; the preset names come from `api.builtinPresets`/`detectPreset`), choosing a field in the import window moves it from the column that had it, Google labels split on ` ::: `, and exports in Google and Outlook CSV formats (`googleTable`/`outlookTable` in `src/core/exportAll.ts`). The Google header names were checked against a real Google CSV (matches exactly); Outlook's are from memory. Google phones go by their Label column (`phone_by_label`, `phoneKind()` in `importContacts.ts`); `:::` in a cell = several values, the first is used; middle name/prefix/suffix go into Full Name and a second email into Notes. Later ideas: vCard import/export, mailing-service export layouts, call lists, optional live Google/Microsoft pull.
- **Left**: owner's real-data check of the import and lists, version number, merge to `main`.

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
- **Distribution lists** (decided 2026-12-03, in 0.2.0): manual lists only (no self-updating saved
  filters). Tables `lists` (name unique, description) and `list_members` (list, contact, added date,
  `opted_out`, opt-out date). A contact can be in any number of lists.
  - Opt-outs: the **global** Marketing Opt Out stays and always wins (never exported from any list).
    Each membership also has its **own** opt-out, copied from the global setting when the contact is
    added to the list, then changed independently. Exported from a list only when neither is set; as
    today, an opted-out email is left out even if another contact has the same address.
  - **Warning when they disagree** (global on, list off): the list's opt-out is shown with a warning
    ("Opted out of all marketing: not sent from this list, whatever the list setting") on the contact
    screen and on that member's row in the Lists tab, and counted on the list ("2 members opted out of
    all marketing"). Nothing is changed automatically. Turning the global opt-out off is when these
    surface: the warnings disappear and those memberships become active again, so the confirmation for
    turning it off names the lists that will start sending.
  - Lists tab: lists with counts (New, Rename, Duplicate, Delete — says how many members); members with
    search, Remove, per-list opt-out tick, **Add contacts…** and **Add all matching…** (rep, state, type,
    email changed since; a one-time fill, not saved). Contact screen: a Lists field with tick boxes and
    the per-list opt-out. Contacts results: select several → Add to list.
  - Email Export: List filter (one or more lists, combined, duplicate emails removed).
  - Import: "add imported contacts to list…" (new or existing); a "Lists" column (`;`-separated).
    Merging duplicates keeps the union of both contacts' lists (opted out of a list if either was).
  - Every change one Undo step (deleting a list included). User guide: Creating a List, Adding Contacts
    to a List, Opting Out of a List, Exporting a List.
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
- `src/renderer/` — React screens: Contacts (+ SignatureDialog), Distribution Lists, Email Export, Check Data, Types (& Territories), Settings; `dialogs/` (import wizard, duplicates, export, add to list).
- `src/ui-shared/` — API client (IPC in the app, HTTP from the browser test server) and data-change events.
- Browser test server: `CONTACTS_DB=<file> npx vite` serves the API at `/__contacts_api/<method>`
  (`vite.devApi.mts`); `CONTACTS_FAKE_CENSUS=1` answers address lookups from a made-up reply.

## Testing

- `npm test` (unit), `npm run typecheck`, `npm run e2e` (browser checks; each check gets fresh data and
  its own server). Use the browser server and the fake Census reply where Electron or the Census service
  is unavailable.
