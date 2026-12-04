# ContactsDB

A desktop contact list for a small sales team: one user, one PC, all data in a single SQLite file
(`contacts.db`) in a folder you choose on first start. Paste an email signature to add a contact, keep
phone numbers in one format, find each contact's county and sales rep from the address, and export
email lists for Mailchimp or Constant Contact. Windows and Linux. Built with Electron, React,
TypeScript and SQLite. MIT licensed.

## What it does

| Feature | How |
|---|---|
| **Paste Signature** | Copy a signature from an email and paste it in (a signature that is a **picture** works too: it is read on the PC, no internet needed). Name, title, company, email, web site, phones and address fill in. Then **Add as New Contact** or **Update** the open contact. If someone at the same company is already in the list, their address, county, sales rep and types fill the gaps. |
| **Copy to New Contact** (Ctrl+D) | New contact with the same company, web site, address, county, sales rep and types. |
| **One phone format** | Every number, typed or pasted any way (`614.555.0134`, `(614) 555-0134`, `+1 614 555 0134 x12`), is stored the same way. Choose the format in Settings; changing it reformats every contact. |
| **Email export** | Contacts whose email changed on or after a date (optionally by list, sales rep, state or type) as a CSV or a Bcc list. **Marketing Opt Out** contacts are never included. Blank, invalid and duplicate emails are left out and counted. |
| **Two dates** | **Email Changed** (set when the email address changes) and **Last Changed** (set on any change). |
| **Address check** (US) | The county comes from the street address via the free US Census Bureau geocoder (no key, no account); the sales rep comes from the county. A ZIP that crosses county lines is handled correctly. |
| **Salespeople and territories** (optional) | Salespeople by initials, name and email with an Active tick; a ZIP / state / county → sales rep table. Turn **Use sales reps and territories** off in Settings and the rep fields, filters and checks disappear (nothing is deleted). |
| **Distribution lists** | Named lists of contacts, filled by hand. Each member has their own opt-out for the list on top of **Marketing Opt Out**, which always wins; the screens warn when the two disagree. Email Export can be limited to one or more lists. |
| **Bad data caught** | An email, phone, ZIP, state or extension that breaks a rule asks "Save anyway?" with the reason. **Check Data** lists every problem in the database. |
| **Automatic updates** | Installed copies check this repository's [Releases](https://github.com/jeffls62/ContactsDB/releases) and update themselves. |
| Everything else | Search, types, undo/redo for every change, automatic backup at every start, restore from backup. |

The address check and the ZIP/state rules are for the United States (and Canada for states/provinces);
elsewhere the app works without them.

## Install

Download the latest installer from [Releases](https://github.com/jeffls62/ContactsDB/releases):
`Contacts-Setup-<version>.exe` (Windows), the AppImage or the `.deb` (Linux). Or build it yourself:
[docs/BUILDING.md](docs/BUILDING.md).

The user guide is in the app (Help → User Guide) and in [docs/](docs/).

## Importing your contacts

**File → Import Contacts…** reads an Excel workbook (.xlsx) or a CSV file: choose the file (and the sheet),
check how its columns are matched (they are matched from their headings, and you can save the matching as
a **preset**), look at a **preview** with the cleaning applied, choose whether to add or replace and
whether to put the imported contacts in a distribution list, then import. A backup is made first, one
Undo reverses the whole import, and a report is saved. Contacts with the same email as one already there
are held in a **duplicates** list: keep the existing one, use the imported one, keep both, fill blanks, or
merge field by field (with "apply to all remaining" for the simple choices).

**File → Import Territories…** loads the ZIP / state / county → sales rep table the same way, and
**File → Export All Contacts…** / **Export Territories…** save everything as Excel or CSV.

A CSV exported from **Google Contacts** or **Outlook** is recognised and matched with a built-in preset; any column can still be changed by hand. **File → Export All Contacts…** can also write a CSV that Google Contacts or Outlook can import.

On first start you can also try the app with **made-up sample data**.

## Development

```bash
npm install
npm test            # unit tests (made-up data)
npm run typecheck
npm run e2e         # browser checks of the real screens (made-up data)
npm run demo        # the screens in a browser on made-up data: http://localhost:5180
npm start           # the desktop app
npm run user-guide  # rebuild the user guide (Word and PDF) from made-up data
```

Tests, screenshots and the user guide use made-up data only (`e2e/fixture.ts`). Never commit real
contacts.

## License

[MIT](LICENSE) © 2026 Jeffrey Sue
