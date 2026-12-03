# Content of the Contacts User Guide, written as Information Mapping maps and blocks.
# Helpers come from docgen.py: title_page, h1, h2, blocks, screen_page, body, VERSION (package.json).
# Block content: a sentence, ('bullets', [...]), ('steps', [(action, result), ...]),
# ('table', headers, rows, widths), ('figure', 'file.png', 'Caption', width_in_inches).
# Inline: **bold**, //italic//, [[anchor|link text]].
T2 = [2100, 4840]          # two-column table inside a block
TS = [3300, 3640]          # task summary: wider task column
T3 = [1900, 2900, 2140]    # three-column table inside a block

title_page()

front('Table of Contents', 'toc')
body.append('__TOC__')

front('List of Figures', 'lof')
body.append('__LOF__')

# ==================================================================================
h1('Introduction, Objective', 'intro')
blocks([
    ('Introduction', 'Contacts is a desktop application that keeps the company\'s list of customer contacts: the people, their companies and addresses, the county and sales rep for each address, and the email lists for marketing blasts. It replaces the Contact Database in Microsoft Access.'),
    ('Purpose of this Document', 'The purpose of this document is to explain how to use Contacts for the everyday tasks, and where to find the detailed steps for each one.'),
    ('Objectives', ['The objectives of this application are to:', ('bullets', [
        'Keep one accurate list of customer contacts, with every phone number in the same format.',
        'Add contacts quickly, from an email signature (text or picture) or by copying a colleague at the same company.',
        'Find the county and sales rep for each address automatically.',
        'Build email lists for marketing blasts that never include anyone who opted out.',
        'Catch mistakes as they are typed, and list any that are already in the data.',
    ])]),
    ('Scope', 'The scope of this document covers the operation and use of Contacts, including installing it, moving the data over from the Access version, and keeping it up to date.'),
    ('Application Notes', [('bullets', [
        'Every change is saved as soon as you leave a field. There is no Save button.',
        'Any change can be reversed with **Undo** (see [[data|How Contacts Keeps the Data]]).',
        'The data is kept in one file, in a folder you choose, with a backup made every time Contacts starts.',
        'Contacts updates itself when a new version is published (see [[updates|Getting Updates]]).',
    ])]),
    ('How to Use this Guide', 'Start with the [[overview|Overview]] and the [[tasks|Operational Tasks]] summary. The summary lists every task, each linked to the map with the detailed steps.'),
])

# ==================================================================================
screen_page('The Contacts Window', 'main.png', 'mainscreen')
h1('Overview', 'overview')
blocks([
    ('Introduction', 'Contacts opens in one window with five tabs (see the [[mainscreen|Contacts Window]]). The **Contacts** tab is where contacts are found, added and changed; the other tabs build email lists, check the data, and hold the lists and settings.'),
    ('Purpose', 'The purpose of this section is to introduce the window, the terms used in this guide, and how Contacts keeps the data.'),
    ('Tabs', [('table', ['Tab', 'Description'], [
        ['**Contacts**', 'Find, add, change and delete contacts ([[find|Finding and Adding]]).'],
        ['**Email Export**', 'Email addresses for a blast ([[export|Exporting Email Addresses]]).'],
        ['**Check Data**', 'Every problem in the data ([[checkdata|Checking the Data]]).'],
        ['**Types & Territories**', 'Types, salespeople, county reps ([[lists|Lists and Settings]]).'],
        ['**Settings**', 'Phone format, updates, database location.'],
    ], T2)]),
    ('Parts of the Contacts Tab', [('table', ['Part', 'Description'], [
        ['Search box and list', 'Every contact by company; the search box narrows the list.'],
        ['Buttons', '**Paste Signature…**, **New Contact**, **Copy to New Contact**, **Delete**.'],
        ['Person', 'Name, title, email and phone numbers.'],
        ['Company and Address', 'Company, address, county and sales rep, with **Check Address**.'],
        ['Types', 'The kinds of work the company does.'],
        ['Mailing and Notes', 'Marketing Opt Out, the two dates, and notes.'],
    ], T2)]),
    ('Menus and Buttons', [('bullets', [
        '**↶ Undo** and **↷ Redo** (top right) reverse and re-apply changes.',
        '**File**: Import from Access…, Back Up Now, Restore from Backup…, Open Data Folder, Move Database Folder…, Exit.',
        '**Help**: User Guide (this document, **F1**) and About Contacts. **Edit** and **View**: copy and paste, and zoom.',
    ])]),
])

h2('Key Terms', 'terms')
blocks([
    ('Introduction', 'This map defines the terms used throughout this guide.'),
    ('Contacts and Companies', [('table', ['Term', 'Definition'], [
        ['Contact', 'One person at one company, with their own name, title, email and phone numbers.'],
        ['Company', 'The name of the contact\'s company. Contacts at the same company share its address, county and sales rep.'],
        ['Type', 'A kind of work, such as **Injection Molding**. A contact can have several.'],
    ], T2)]),
    ('Dates', [('table', ['Term', 'Definition'], [
        ['Email Changed', 'The date the email address last changed. The email export uses it to pick the contacts to include.'],
        ['Last Changed', 'The date anything on the contact last changed.'],
    ], T2)]),
    ('Territories', [('table', ['Term', 'Definition'], [
        ['County', 'The county of the contact\'s address. It decides the sales rep.'],
        ['Sales Rep', 'The salesperson for the contact, shown by initials (for example **MNO**).'],
        ['Sales Rep by County', 'The list that gives each county its sales rep (the territory list).'],
    ], T2)]),
    ('Email Lists', [('table', ['Term', 'Definition'], [
        ['Marketing Opt Out', 'The contact asked not to receive email blasts. They are never included in an email export.'],
        ['Email blast', 'A marketing email sent to many contacts at once from an email program, using the addresses exported from Contacts.'],
    ], T2)]),
])

h2('How Contacts Keeps the Data', 'data')
blocks([
    ('Introduction', 'Contacts saves every change as it is made and keeps backups, so nothing needs to be saved by hand.'),
    ('Saving', 'A field is saved when you leave it: by pressing **Tab** or **Enter**, or by clicking somewhere else. Drop-down lists and tick boxes are saved as soon as they change.'),
    ('Undo and Redo', [('bullets', [
        'Click **↶ Undo**, or press **Ctrl+Z** outside a text box, to reverse the last change. Undo again to go further back.',
        'Click **↷ Redo**, or press **Ctrl+Y**, to put back a change that was undone.',
        'Undo works for every change, including deleting a contact. The list of changes is cleared when Contacts is closed.',
    ])]),
    ('Backups', 'A copy of the database is made every time Contacts starts (the last 30 are kept), and before every import, restore, or move. See [[backups|Backing Up and Restoring]].'),
    ('Checks While Typing', 'Phone numbers are put in the standard format, and emails, ZIP codes and states are checked when you leave the field. A value that does not look right is questioned before it is saved (see [[warnings|Answering a "Save It Anyway?" Question]]).'),
    ('Keyboard Shortcuts', [('table', ['Keys', 'Action'], [
        ['**Ctrl+F**', 'Go to the search box.'],
        ['**Ctrl+D**', 'Copy the open contact to a new contact at the same company.'],
        ['**Ctrl+Z** / **Ctrl+Y**', 'Undo / Redo (outside a text box).'],
        ['**Enter**, **Esc**', 'In a text box: save and leave / go back to the saved value.'],
        ['**F1**', 'Open this user guide.'],
    ], T2)]),
])

# ==================================================================================
h1('Operational Tasks', 'tasks')
blocks([
    ('Introduction', 'This section summarizes every task in Contacts, in two maps. Each task links to its own map with the detailed steps.'),
    ('Purpose', 'The purpose of this section is to show at a glance what can be done in Contacts, and where to find how.'),
    ('Sections', [('table', ['Section Title', 'Description'], [
        ['[[tasks1|Everyday Contact Tasks]]', 'Finding and adding contacts, and keeping them up to date.'],
        ['[[tasks2|Email, List and Data Tasks]]', 'Email lists, checking the data, lists and settings, installing, updates and backups.'],
    ], T2)]),
])

h2('Everyday Contact Tasks', 'tasks1')
blocks([
    ('Introduction', 'These are the tasks done most often. Click a task for the detailed steps.'),
    ('Finding and Adding Contacts', [('table', ['Task', 'Summary'], [
        ['[[search|Finding a Contact]]', 'Type any part of a name, company, email or phone.'],
        ['[[sigtext|Adding a Contact from an Email Signature]]', 'Paste the signature; check the fields; add.'],
        ['[[sigpicture|Adding a Contact from a Signature Picture]]', 'Paste the picture; Contacts reads the text.'],
        ['[[copy|Adding a Colleague at the Same Company]]', 'Keep the company and address; type the person.'],
        ['[[newcontact|Adding a Contact by Hand]]', 'An empty contact to fill in.'],
    ], TS)]),
    ('Keeping Contacts Up to Date', [('table', ['Task', 'Summary'], [
        ['[[edit|Changing a Contact]]', 'Type in a field and leave it; it saves itself.'],
        ['[[warnings|Answering a "Save It Anyway?" Question]]', 'Fix a doubtful value, or save it as typed.'],
        ['[[address|Checking an Address]]', 'County and sales rep from the address.'],
        ['[[optout|Marking a Contact as Opted Out]]', 'Never include them in email blasts.'],
        ['[[delete|Deleting a Contact]]', 'Delete; Undo brings it back.'],
    ], TS)]),
])

h2('Email, List and Data Tasks', 'tasks2')
blocks([
    ('Introduction', 'These tasks build email lists, keep the data correct, and look after the installation. Click a task for the detailed steps.'),
    ('Email Lists and Data Quality', [('table', ['Task', 'Summary'], [
        ['[[export|Exporting Email Addresses]]', 'Pick by date, rep, state or type; save a CSV.'],
        ['[[checkdata|Checking the Data]]', 'Every problem in the data, to fix one by one.'],
    ], TS)]),
    ('Lists and Settings', [('table', ['Task', 'Summary'], [
        ['[[types|Managing Types]]', 'Add, rename or delete types of work.'],
        ['[[salespeople|Managing Salespeople]]', 'Add initials, or mark someone inactive.'],
        ['[[countyrep|Changing a County\'s Sales Rep]]', 'Give a county a different rep.'],
        ['[[phoneformat|Choosing the Phone Number Format]]', 'How every phone number is written.'],
    ], TS)]),
    ('Installing and Looking After the Data', [('table', ['Task', 'Summary'], [
        ['[[install|Installing Contacts]]', 'Setup program, data folder, first import.'],
        ['[[importing|Importing from the Access Database]]', 'Load a new export from Access.'],
        ['[[updates|Getting Updates]]', 'New versions install themselves.'],
        ['[[move|Moving the Database]]', 'Put the data on another folder or drive.'],
        ['[[backups|Backing Up and Restoring]]', 'Extra backups; going back to one.'],
    ], TS)]),
])

# ==================================================================================
h1('Finding and Adding Contacts', 'find')
blocks([
    ('Introduction', 'This section covers finding a contact in the list and the four ways to add one.'),
    ('Purpose', 'The purpose of this section is to explain each way of adding a contact, so the quickest one can be used each time.'),
    ('Sections', [('table', ['Section Title', 'Description'], [
        ['[[search|Finding a Contact]]', 'Searching the list.'],
        ['[[sigtext|Adding a Contact from an Email Signature]]', 'The quickest way: paste the signature.'],
        ['[[sigpicture|Adding a Contact from a Signature Picture]]', 'For signatures that are a picture.'],
        ['[[copy|Adding a Colleague at the Same Company]]', 'Copy a contact\'s company and address.'],
        ['[[newcontact|Adding a Contact by Hand]]', 'An empty contact to fill in.'],
    ], T2)]),
    ('Which Way to Use', [('table', ['When', 'Use'], [
        ['The person\'s email has a signature', '**Paste Signature…** (text or picture).'],
        ['A colleague at the same company is already in the list', '**Copy to New Contact**, or Paste Signature (it fills in the company address by itself).'],
        ['Neither', '**New Contact**.'],
    ], T2)]),
])

h2('Finding a Contact', 'search')
blocks([
    ('Introduction', 'The search box at the top of the list finds contacts by any part of their details.'),
    ('Finding a Contact', [('steps', [
        ('On the **Contacts** tab, click in the search box (or press **Ctrl+F**).', 'The cursor is in the search box.'),
        ('Type part of a name, company, email, city, state, ZIP, title, sales rep, or phone number.', 'The list shows only the matching contacts, with the number found.'),
        ('Click the contact in the list.', 'The contact opens on the right.'),
    ])]),
    ('Search Example', [('figure', 'search.png', 'Searching for "dayton"', 2.8)]),
    ('Notes', [('bullets', [
        'Several words find contacts that match all of them, for example **brightline okafor**.',
        'Phone numbers match however they are typed: **9375550142** finds 937-555-0142.',
        'Clear the search box to see every contact again.',
    ])]),
])

screen_page('The Paste Signature Window', 'signature-text.png', 'fig-sigtext')
h2('Adding a Contact from an Email Signature', 'sigtext')
blocks([
    ('Introduction', 'Paste Signature reads a signature copied from an email and fills in the contact\'s fields. If someone at the same company is already in the list, their address, county, sales rep and types fill in what the signature leaves out.'),
    ('Adding the Contact', [('steps', [
        ('In the email, select the signature (name down to the last line) and copy it (**Ctrl+C**).', 'The signature is copied.'),
        ('On the **Contacts** tab, click **Paste Signature…**.', 'The Paste Signature window opens.'),
        ('Paste the signature into the box on the left (**Ctrl+V**).', 'The fields on the right fill in as you paste.'),
        ('Check each field and correct any that are wrong.', 'Fields in yellow came from another contact at the same company.'),
        ('Click **Add as New Contact**.', 'The new contact opens, ready to use.'),
    ])]),
    ('Paste Signature Window', 'See [[fig-sigtext|The Paste Signature Window]]: the signature on the left, the fields on the right, and the company address in yellow, filled in from a colleague.'),
    ('Results', [('bullets', [
        'Phone numbers are put in the standard format; a fax number is left out.',
        'If the signature has its own address, the county and sales rep are found from it (see [[address|Checking an Address]]).',
        'Lines that could not be placed in a field are listed under **Not used**, to copy by hand if needed.',
    ])]),
    ('Notes', [('bullets', [
        '**Update** //name// puts the signature\'s details on the contact that is open instead, after showing what will change.',
        'Untick **Same company as …** to keep the colleague\'s address out.',
        'A doubtful value (such as a phone number with a digit missing) is questioned before saving (see [[warnings|Answering a "Save It Anyway?" Question]]).',
    ])]),
])

screen_page('A Signature Picture Read into the Fields', 'signature-picture.png', 'fig-sigpicture')
h2('Adding a Contact from a Signature Picture', 'sigpicture')
blocks([
    ('Introduction', 'Some signatures are a picture rather than text. Paste Signature reads the text in the picture on this computer (no internet is needed) and then fills in the fields as for a text signature.'),
    ('Adding the Contact', [('steps', [
        ('In the email, right-click the signature picture and choose **Copy** (or save it as a file).', 'The picture is copied.'),
        ('On the **Contacts** tab, click **Paste Signature…**.', 'The Paste Signature window opens.'),
        ('Click in the box on the left and press **Ctrl+V** (or click **Choose Picture…** and pick the saved file, or drag the picture onto the box).', '**Reading the picture…** shows for a second or two.'),
        ('Check each field and correct any that are wrong.', 'The text read from the picture is in the box on the left.'),
        ('Click **Add as New Contact**.', 'The new contact opens, ready to use.'),
    ])]),
    ('Signature Picture Example', 'See [[fig-sigpicture|A Signature Picture Read into the Fields]]: the text read from the picture is on the left, and the fields filled from it on the right.'),
    ('Notes', [('bullets', [
        'Logos and icons in the picture are ignored. The company is taken from the web site or email address when the logo cannot be read.',
        'Small or fancy text may be misread: always check the fields before adding.',
        'The first picture after Contacts starts takes a little longer.',
    ])]),
])

screen_page('A Contact Copied from a Colleague', 'copy.png', 'fig-copy')
h2('Adding a Colleague at the Same Company', 'copy')
blocks([
    ('Introduction', '**Copy to New Contact** makes a new contact at the same company as the one that is open, so only the person\'s own details need typing.'),
    ('Adding the Colleague', [('steps', [
        ('Open a contact at the company (see [[search|Finding a Contact]]).', 'The contact is shown on the right.'),
        ('Click **Copy to New Contact** (or press **Ctrl+D**).', 'A new contact opens with the company details filled in and the cursor in **First Name**.'),
        ('Type the first and last name, title, email, and phone numbers.', 'Each field is saved as you leave it.'),
    ])]),
    ('What Is Copied', [('table', ['Copied', 'Left empty'], [
        ['Company, web site, street, city, state, ZIP, county, sales rep, types', 'Name, title, email, phone numbers, notes, Marketing Opt Out'],
    ], [3470, 3470])]),
    ('Copied Contact', 'See [[fig-copy|A Contact Copied from a Colleague]]: the company and address are filled in, and the person\'s fields are empty.'),
    ('Notes', 'The **Email Changed** date is set when the new contact\'s email is typed, so the contact is included in the next email export.'),
])

h2('Adding a Contact by Hand', 'newcontact')
blocks([
    ('Introduction', '**New Contact** adds an empty contact to fill in, for when there is no signature and no colleague to copy.'),
    ('Adding the Contact', [('steps', [
        ('On the **Contacts** tab, click **New Contact**.', 'An empty contact opens with the cursor in **First Name**.'),
        ('Type the details, pressing **Tab** to move from field to field.', 'Each field is saved as you leave it.'),
        ('Type the street address and ZIP code.', 'The county and sales rep are found from the address (see [[address|Checking an Address]]).'),
        ('Tick the **Types** that apply.', 'The contact is complete.'),
    ])]),
    ('Notes', [('bullets', [
        'The contact is saved as soon as **New Contact** is clicked. If it is not needed after all, click **Undo** or **Delete**.',
        'Phone numbers can be typed any way; they are put in the standard format (see [[phoneformat|Choosing the Phone Number Format]]).',
    ])]),
])

# ==================================================================================
h1('Keeping Contacts Up to Date', 'update')
blocks([
    ('Introduction', 'This section covers changing a contact, the checks Contacts makes as you type, finding the county and sales rep, opting out of email, and deleting.'),
    ('Sections', [('table', ['Section Title', 'Description'], [
        ['[[edit|Changing a Contact]]', 'Changing any field.'],
        ['[[warnings|Answering a "Save It Anyway?" Question]]', 'What to do when a value is questioned, and values marked in red.'],
        ['[[address|Checking an Address]]', 'County and sales rep from the address.'],
        ['[[optout|Marking a Contact as Opted Out]]', 'Leaving a contact out of email blasts.'],
        ['[[delete|Deleting a Contact]]', 'Removing a contact.'],
    ], T2)]),
])

h2('Changing a Contact', 'edit')
blocks([
    ('Introduction', 'Any field of a contact can be changed in place. There is no Save button: each field saves itself when you leave it.'),
    ('Changing a Field', [('steps', [
        ('Open the contact (see [[search|Finding a Contact]]).', 'The contact is shown on the right.'),
        ('Click in the field and type the new value.', 'The field shows what you typed.'),
        ('Press **Tab** or **Enter**, or click somewhere else.', 'The change is saved. **Last Changed** becomes today.'),
    ])]),
    ('What Contacts Does with the Value', [('table', ['Field', 'What happens'], [
        ['Phone numbers', 'Put in the standard format; an extension typed after the office number goes into **Ext**.'],
        ['Email', 'Trimmed and put in lower case. **Email Changed** becomes today.'],
        ['State', 'Put in capitals.'],
        ['County', 'The sales rep for the county is filled in.'],
        ['Street or ZIP', 'The county and sales rep are looked up (see [[address|Checking an Address]]).'],
        ['First or last name', '**Full Name** follows, unless it was written differently (for example with a middle initial).'],
    ], T2)]),
    ('Notes', [('bullets', [
        '**Esc** in a field puts back the saved value before you leave it.',
        'The **Email Changed** date can also be set by hand, in **Mailing and Notes**.',
        'To reverse a change after leaving the field, click **↶ Undo**.',
    ])]),
])

screen_page('A Contact with Values to Check', 'problems.png', 'fig-problems')
h2('Answering a "Save It Anyway?" Question', 'warnings')
blocks([
    ('Introduction', 'When an email, phone number, extension, ZIP code or state does not look right, Contacts says why and asks before saving it. You decide.'),
    ('Values that Are Questioned', [('table', ['Field', 'Questioned when'], [
        ['Email', 'It has a space, or is not like name@company.com.'],
        ['Phone', 'It is not 10 digits (an overseas number starting with **+** is accepted).'],
        ['ZIP', 'It is not 5 digits (or ZIP+4).'],
        ['State', 'It is not a US state or Canadian province code.'],
    ], T2)]),
    ('Answering the Question', [('steps', [
        ('Read the reason, for example "Cell Phone has 9 digits; a US number has 10."', 'The question asks **Save it anyway?**'),
        ('To fix the value, click **Cancel**.', 'Nothing is saved; the cursor is back in the field with your text, ready to correct.'),
        ('To keep the value as typed, click **OK**.', 'The value is saved and outlined in red on the contact.'),
    ])]),
    ('Values Marked in Red', 'See [[fig-problems|A Contact with Values to Check]]: values saved anyway are outlined in red, and listed at the top of the contact.'),
    ('Notes', [('bullets', [
        'The box at the top of the contact lists everything to check on it. Fixing a value removes its outline.',
        '**Check Data** lists every contact with something to check (see [[checkdata|Checking the Data]]).',
    ])]),
])

h2('Checking an Address', 'address')
blocks([
    ('Introduction', 'The county of an address decides the sales rep. Contacts finds the county from the street address, using the free US Census Bureau address service, and then fills in the sales rep from the [[countyrep|Sales Rep by County]] list.'),
    ('When It Happens', 'Automatically when the street or ZIP code is changed, and whenever **Check Address** is clicked.'),
    ('Checking an Address', [('steps', [
        ('Open the contact and make sure **Street Address** and **ZIP** are filled in.', 'The address is ready to check.'),
        ('Click **Check Address**.', 'A green note shows the address found, the county, and the sales rep, and fills them in.'),
        ('If the note asks to choose a sales rep (the county has two), choose one and click **Use**.', 'The sales rep is filled in.'),
    ])]),
    ('Address Check Result', [('figure', 'address.png', 'The county and sales rep found from the street address', 4.7)]),
    ('When the Address Is Not Found', [('table', ['Note', 'What to do'], [
        ['County taken from the ZIP code', 'Click **Use these** if it is right. Check it if the ZIP crosses county lines.'],
        ['Could not be matched', 'Check the street and ZIP, or type the county by hand.'],
        ['No internet connection', 'Try again later, or type the county by hand.'],
    ], T2)]),
    ('Notes', 'The words next to **County** show where it came from: from Access, from the street address (Census), from the ZIP code, or typed in.'),
])

h2('Marking a Contact as Opted Out', 'optout')
blocks([
    ('Introduction', 'A contact who asked not to receive marketing email is marked **Marketing Opt Out**. They are never included in an email export.'),
    ('Marking the Contact', [('steps', [
        ('Open the contact.', 'The contact is shown on the right.'),
        ('In **Mailing and Notes**, tick **Marketing Opt Out**.', 'The note shows "Never included in email exports" with today\'s date. The list shows **opted out** under the name.'),
    ])]),
    ('Mailing and Notes', [('figure', 'mailing.png', 'Mailing and Notes, with Marketing Opt Out and the two dates', 4.7)]),
    ('Rules', [('bullets', [
        'An opted-out email address is left out even if another contact has the same address.',
        'Untick **Marketing Opt Out** only if the person asks to receive email again.',
    ])]),
])

h2('Deleting a Contact', 'delete')
blocks([
    ('Introduction', '**Delete** removes the open contact. It can be brought back with Undo until Contacts is closed.'),
    ('Deleting the Contact', [('steps', [
        ('Open the contact.', 'The contact is shown on the right.'),
        ('Click **Delete** (top right).', 'Contacts asks to confirm.'),
        ('Click **OK**.', 'The contact is removed and the next one in the list opens.'),
    ])]),
    ('Bringing It Back', [('steps', [
        ('Click **↶ Undo** (or press **Ctrl+Z**).', 'The contact is back, with all its details and types.'),
    ])]),
    ('Notes', 'A contact who only changed company is better changed than deleted: update the company and address, or copy a colleague at the new company.'),
])

# ==================================================================================
h1('Email Lists and Data Quality', 'emaillists')
blocks([
    ('Introduction', 'This section covers building the email list for a marketing blast and finding problems in the data.'),
    ('Sections', [('table', ['Section Title', 'Description'], [
        ['[[export|Exporting Email Addresses]]', 'The addresses for an email blast.'],
        ['[[checkdata|Checking the Data]]', 'Every problem in the data, with links to fix them.'],
    ], T2)]),
])

screen_page('The Email Export Tab', 'export.png', 'fig-export')
h2('Exporting Email Addresses', 'export')
blocks([
    ('Introduction', 'The **Email Export** tab lists the email addresses for a marketing blast, for example everyone whose email changed since the last blast. Contacts who opted out are never included.'),
    ('Exporting the Addresses', [('steps', [
        ('Click the **Email Export** tab.', 'The list shows contacts whose email changed in the last six months.'),
        ('In **Which date**, choose **Email changed** (usual) or **Anything changed**.', 'The list follows the choice.'),
        ('In **On or after**, pick the date (for example the date of the last blast), or click **Any date**.', 'The number of addresses shows under the filters.'),
        ('Optionally choose a **Sales rep**, **State**, or **Type**.', 'The list shows only those contacts.'),
        ('Click **Save as CSV…** and save the file.', 'A CSV file with the addresses is saved, ready for the email program.'),
    ])]),
    ('Email Export Tab', 'See [[fig-export|The Email Export Tab]]: the choices at the top, the counts of addresses included and left out, and the list.'),
    ('Results', [('bullets', [
        'The CSV has Email, First Name, Last Name, Company, Title, City, State, Sales Rep, and the two dates. It opens in Excel.',
        '**Copy Addresses** copies the addresses separated by semicolons, to paste into an email\'s Bcc.',
        'Left out, and counted: opted out, no email, not a valid address, and duplicates (each address once).',
    ])]),
    ('Notes', 'Invalid addresses are listed under the counts. Fix them on the Contacts tab to include them.'),
])

screen_page('The Check Data Tab', 'checkdata.png', 'fig-checkdata')
h2('Checking the Data', 'checkdata')
blocks([
    ('Introduction', 'The **Check Data** tab lists every problem in the data, grouped by kind, using the same rules as the checks while typing.'),
    ('Fixing the Problems', [('steps', [
        ('Click the **Check Data** tab.', 'The problems are listed by kind, with the number of each.'),
        ('Click a row.', 'The contact opens on the Contacts tab, with the problem outlined in red.'),
        ('Fix the value and leave the field.', 'The outline goes away.'),
        ('Click the **Check Data** tab again.', 'The fixed problem is no longer listed.'),
    ])]),
    ('Check Data Tab', 'See [[fig-checkdata|The Check Data Tab]]: one group per kind of problem, each row a contact.'),
    ('Kinds of Problem', [('table', ['Kind', 'Meaning'], [
        ['Email, phone, ZIP, state', 'A value that does not look right (saved anyway, or from Access).'],
        ['Same email on more than one contact', 'A shared mailbox (fine) or a duplicate contact.'],
        ['No county, no sales rep', 'In the states with sales territories: the address needs checking.'],
        ['County not in the territory list', 'Usually a misspelled county; the likely one is suggested.'],
        ['Sales rep differs from the county\'s rep', 'May be on purpose (a key account), or out of date.'],
    ], T2)]),
    ('Notes', 'County and sales rep are checked only in the states that have sales territories.'),
])

# ==================================================================================
screen_page('The Types & Territories Tab', 'lists.png', 'fig-lists')
h1('Lists and Settings', 'lists')
blocks([
    ('Introduction', 'The **Types & Territories** tab holds the lists used on every contact; the **Settings** tab holds the phone format, updates, and the database location.'),
    ('Types and Territories Tab', 'See [[fig-lists|The Types & Territories Tab]]: Salespeople and Types on the left, Sales Rep by County on the right.'),
    ('Sections', [('table', ['Section Title', 'Description'], [
        ['[[types|Managing Types]]', 'The types of work.'],
        ['[[salespeople|Managing Salespeople]]', 'The salespeople\'s initials.'],
        ['[[countyrep|Changing a County\'s Sales Rep]]', 'The Sales Rep by County list.'],
        ['[[phoneformat|Choosing the Phone Number Format]]', 'How phone numbers are written.'],
    ], T2)]),
])

h2('Managing Types', 'types')
blocks([
    ('Introduction', 'Types are the kinds of work a company does, ticked on each contact. The list is on the **Types & Territories** tab.'),
    ('Adding a Type', [('steps', [
        ('Type the name in the **New type** box under the list.', 'The **Add** button is available.'),
        ('Click **Add**.', 'The type is added to the list and to every contact\'s Types.'),
    ])]),
    ('Renaming a Type', [('steps', [
        ('Click the type\'s name in the list, type the new name, and press **Enter**.', 'The type is renamed on every contact.'),
    ])]),
    ('Rules', [('bullets', [
        'A type used by any contact cannot be deleted; the **Contacts** column shows how many use it.',
        'Remove it from those contacts first, or rename it instead.',
    ])]),
])

h2('Managing Salespeople', 'salespeople')
blocks([
    ('Introduction', 'The **Salespeople** list holds each salesperson\'s initials and whether they are active. The **Sales Rep** box on a contact offers active salespeople only.'),
    ('Adding a Salesperson', [('steps', [
        ('On the **Types & Territories** tab, type the initials in the box under **Salespeople**.', 'The **Add** button is available.'),
        ('Click **Add**.', 'The initials are added, active.'),
    ])]),
    ('When Someone Leaves', [('steps', [
        ('Untick **Active** for their initials.', 'They are no longer offered for new contacts. Their contacts and counties keep their initials.'),
        ('Give their counties to another salesperson (see [[countyrep|Changing a County\'s Sales Rep]]).', 'New contacts in those counties get the new rep.'),
    ])]),
    ('Rules', [('bullets', [
        'Only initials on the list can be used as a sales rep.',
        'A salesperson with contacts or counties cannot be deleted; untick **Active** instead.',
    ])]),
])

h2('Changing a County\'s Sales Rep', 'countyrep')
blocks([
    ('Introduction', 'The **Sales Rep by County** list gives each county its sales rep. Changing the rep for a county changes it for every ZIP code in that county.'),
    ('Changing the Rep', [('steps', [
        ('On the **Types & Territories** tab, type the county, state, ZIP or rep in the search box above **Sales Rep by County**.', 'The matching rows are listed.'),
        ('In the **Sales Rep** column, choose the new rep for the county.', 'A message confirms how many ZIP codes now have that rep.'),
    ])]),
    ('Rules', [('bullets', [
        'Contacts already in the county keep their sales rep. Change those contacts if they should move too.',
        'Contacts whose rep differs from their county\'s are listed on **Check Data**.',
    ])]),
])

screen_page('The Settings Tab', 'settings.png', 'fig-settings')
h2('Choosing the Phone Number Format', 'phoneformat')
blocks([
    ('Introduction', 'Every phone number is stored in one format, however it is typed or pasted. The format is chosen on the **Settings** tab.'),
    ('Formats', [('table', ['Choice', 'Example'], [
        ['Dashes (as delivered)', '614-578-0434'],
        ['Parentheses', '(614) 578-0434'],
        ['Dots', '614.578.0434'],
    ], T2)]),
    ('Changing the Format', [('steps', [
        ('Click the **Settings** tab.', 'The settings are shown.'),
        ('Under **Phone number format**, click the format.', 'Every phone number on every contact is rewritten in that format.'),
    ])]),
    ('Settings Tab', 'See [[fig-settings|The Settings Tab]]: Phone number format, Updates, Database location, and Data.'),
    ('Notes', [('bullets', [
        'The change can be reversed with **↶ Undo**.',
        'The office phone has its own **Ext** box; other numbers keep an extension as " x123".',
    ])]),
])

# ==================================================================================
h1('Installing and Looking After the Data', 'setup')
blocks([
    ('Introduction', 'This section covers installing Contacts, importing the data from Access, updates, and the database and its backups.'),
    ('Sections', [('table', ['Section Title', 'Description'], [
        ['[[install|Installing Contacts]]', 'The setup program and the first start.'],
        ['[[importing|Importing from the Access Database]]', 'Loading the data from Access.'],
        ['[[updates|Getting Updates]]', 'How new versions arrive.'],
        ['[[move|Moving the Database]]', 'Putting the data on another drive or folder.'],
        ['[[backups|Backing Up and Restoring]]', 'Extra backups, and going back to one.'],
    ], T2)]),
    ('Where the Data Is', [('table', ['Item', 'Location'], [
        ['Database', '**contacts.db** in the data folder chosen at the first start.'],
        ['Backups', '**Backups** in the data folder.'],
        ['Import reports', '**Import reports** in the data folder.'],
    ], T2)]),
])

h2('Installing Contacts', 'install')
blocks([
    ('Introduction', 'Contacts is installed with a setup program. Administrator rights are not needed. After the first installation it updates itself.'),
    ('Installing', [('steps', [
        (f'Run the setup program (**Contacts-Setup-{VERSION}.exe**, from the releases page or built with the install script).', 'Windows may show "Windows protected your PC".'),
        ('If it does, click **More info**, then **Run anyway**.', 'The setup window opens.'),
        ('Keep the folder suggested (or choose another) and click **Install**.', 'Contacts is installed, with shortcuts on the desktop and in the Start menu.'),
    ])]),
    ('Starting the First Time', [('steps', [
        ('Start **Contacts** from the desktop or the Start menu.', 'Contacts asks "Where should Contacts keep its data?".'),
        ('Click **Choose a Folder…** and pick the folder (any drive), or click **Use …Documents\\Contacts**.', 'The message "Contacts has no data yet" appears.'),
        ('Click **Import from Access…** and continue with [[importing|Importing from the Access Database]].', 'The contacts are loaded.'),
    ])]),
    ('Notes', [('bullets', [
        'The "Windows protected your PC" message appears because the setup program is not signed. It appears only once.',
        'Installing a new version never changes the data.',
    ])]),
])

h2('Importing from the Access Database', 'importing')
blocks([
    ('Introduction', 'The import loads the contacts, types and Sales Rep by County list from an export of the Access Contact Database. It replaces all the data in Contacts.'),
    ('Before Starting', 'Make the export in Access with the export script (**ExportEverything**), and zip the folder it creates.'),
    ('Importing', [('steps', [
        ('Click **File → Import from Access…**.', 'A file window opens.'),
        ('Choose the export .zip file and click **Open**.', 'If Contacts already has data, it asks to confirm replacing it.'),
        ('Click **Replace all data**.', 'A backup is made, then the data is imported.'),
        ('Read the result and click **OK** (or **Open full report**).', 'The Contacts tab shows the imported contacts.'),
    ])]),
    ('What the Import Fixes', [('bullets', [
        'Phone numbers in the standard format; emails trimmed and in lower case; type names trimmed.',
        'ZIP codes that lost their leading zero in Access (New Jersey, New England) get it back.',
        'Invisible characters copied into emails are removed.',
    ])]),
    ('Rules', [('bullets', [
        'Everything changed in Contacts since the last import is replaced. Make changes in Access until the final import.',
        'The settings and the salespeople\'s Active ticks are kept.',
        'Records the import could not fix are listed in the report; **Check Data** lists them too.',
    ])]),
])

h2('Getting Updates', 'updates')
blocks([
    ('Introduction', 'Contacts updates itself. When a new version is published, it downloads in the background and installs when Contacts restarts. The data is not touched.'),
    ('How Updates Arrive', [('numbered', [
        'Contacts checks for a new version a few seconds after it starts, and twice a day while it is open.',
        'A new version downloads in the background while you work.',
        'Contacts asks to **Restart Now**, or installs the new version the next time it is closed.',
    ])]),
    ('Checking Now', [('steps', [
        ('Click the **Settings** tab.', 'The **Updates** panel shows the version and the last check.'),
        ('Click **Check Now**.', 'Contacts says it is the latest version, or starts downloading the new one.'),
        ('When the new version is downloaded, click **Restart and Install**.', 'Contacts closes, installs the update, and starts again.'),
    ])]),
    ('Turning Updates Off', 'Untick **Check for updates automatically** in **Settings → Updates**. **Check Now** still works.'),
    ('Notes', [('bullets', [
        'New versions come from the public releases page, which holds installers only, never data.',
        'Without an internet connection, the check waits until next time.',
    ])]),
])

h2('Moving the Database', 'move')
blocks([
    ('Introduction', 'The database and its backups can be moved to another folder or drive at any time, for example to a drive that is backed up.'),
    ('Moving the Database', [('steps', [
        ('Click the **Settings** tab.', '**Database location** shows the folder in use.'),
        ('Click **Move Database…** and choose the new folder.', 'Contacts shows where the data is and where it will go.'),
        ('Click **Move**.', 'Contacts makes a backup, copies the database with its backups and import reports, checks the copy, and removes the old copies.'),
    ])]),
    ('Rules', [('bullets', [
        'If anything goes wrong, nothing is changed and the data stays where it was.',
        'A folder that already has a Contacts database is refused.',
        'A folder on another computer works, but the network must be connected whenever Contacts runs.',
    ])]),
    ('If the Folder Is Missing', 'If the data folder is on a drive that is not connected when Contacts starts, Contacts says so and offers **Try Again**, **Choose Another Folder…**, or **Quit**.'),
    ('Notes', '**Open Folder** (Settings) or **File → Open Data Folder** opens the data folder.'),
])

h2('Backing Up and Restoring', 'backups')
blocks([
    ('Introduction', 'Contacts makes a backup every time it starts, and before every import, restore, or move. Any backup can be restored.'),
    ('Making an Extra Backup', [('steps', [
        ('Click **File → Back Up Now**.', 'A message shows the name of the backup file.'),
    ])]),
    ('Restoring a Backup', [('steps', [
        ('Click **File → Restore from Backup…**.', 'A file window opens in the **Backups** folder.'),
        ('Choose the backup (the name holds its date and time) and click **Open**.', 'Contacts asks to confirm, showing how many contacts the backup has.'),
        ('Click **Restore**.', 'A backup of the current data is made first, then the chosen backup becomes the data.'),
    ])]),
    ('Facts', [('bullets', [
        'The last 30 backups are kept; older ones are removed automatically.',
        'Backups are in the **Backups** folder inside the data folder.',
    ])]),
    ('Notes', 'A restore can itself be reversed by restoring the "before-restore" backup it made.'),
])
