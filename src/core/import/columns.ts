// What a column in an imported file can be, and how columns are matched from their headers
// ("E-mail", "Email Address", "Mobile", "Postal Code", ...). The person can change every match.

export type ContactField =
  | 'name' | 'first_name' | 'last_name' | 'company' | 'title' | 'website' | 'email'
  | 'cell_phone' | 'office_phone' | 'office_ext' | 'other_phone'
  | 'street' | 'street2' | 'city' | 'state' | 'zip' | 'county' | 'sales_rep'
  | 'types' | 'lists' | 'marketing_opt_out' | 'notes' | 'date';

export interface FieldInfo {
  field: ContactField;
  label: string;
  /** Header spellings that match (compared without case, spaces or punctuation) */
  synonyms: string[];
}

export const CONTACT_FIELDS: FieldInfo[] = [
  { field: 'name', label: 'Full Name', synonyms: ['name', 'full name', 'contact', 'contact name', 'display name'] },
  { field: 'first_name', label: 'First Name', synonyms: ['first name', 'first', 'given name', 'firstname', 'fname'] },
  { field: 'last_name', label: 'Last Name', synonyms: ['last name', 'last', 'surname', 'family name', 'lastname', 'lname'] },
  { field: 'company', label: 'Company', synonyms: ['company', 'company name', 'organization', 'organisation', 'business', 'account', 'account name', 'employer', 'firm'] },
  { field: 'title', label: 'Title', synonyms: ['title', 'job title', 'position', 'role'] },
  { field: 'website', label: 'Web Site', synonyms: ['web site', 'website', 'web', 'url', 'web page', 'homepage', 'company website'] },
  { field: 'email', label: 'Email', synonyms: ['email', 'e-mail', 'email address', 'e-mail address', 'mail', 'email 1', 'primary email', 'work email'] },
  { field: 'cell_phone', label: 'Cell Phone', synonyms: ['cell', 'cell phone', 'mobile', 'mobile phone', 'cellular'] },
  { field: 'office_phone', label: 'Office Phone', synonyms: ['office phone', 'phone', 'work phone', 'business phone', 'telephone', 'tel', 'phone number', 'main phone', 'direct', 'direct phone'] },
  { field: 'office_ext', label: 'Office Ext', synonyms: ['ext', 'extension', 'office phone ext', 'office ext', 'phone ext', 'phone extension'] },
  { field: 'other_phone', label: 'Other Phone', synonyms: ['other phone', 'home phone', 'phone 2', 'alternate phone', 'other'] },
  { field: 'street', label: 'Street Address', synonyms: ['street', 'street address', 'address', 'address 1', 'address line 1', 'mailing address', 'business street', 'street 1'] },
  { field: 'street2', label: 'Street Address 2', synonyms: ['address 2', 'address line 2', 'street 2', 'suite', 'business street 2'] },
  { field: 'city', label: 'City', synonyms: ['city', 'town', 'business city'] },
  { field: 'state', label: 'State', synonyms: ['state', 'st', 'province', 'state province', 'region', 'business state'] },
  { field: 'zip', label: 'ZIP', synonyms: ['zip', 'zip code', 'zipcode', 'postal code', 'postcode', 'postal', 'business postal code'] },
  { field: 'county', label: 'County', synonyms: ['county'] },
  { field: 'sales_rep', label: 'Sales Rep', synonyms: ['sales rep', 'salesperson', 'rep', 'sales representative', 'owner', 'account owner', 'territory rep'] },
  { field: 'types', label: 'Types', synonyms: ['type', 'types', 'category', 'categories', 'industry', 'type 1', 'type 2', 'type 3'] },
  { field: 'lists', label: 'Lists', synonyms: ['list', 'lists', 'distribution list', 'distribution lists', 'mailing list', 'mailing lists', 'groups', 'group'] },
  { field: 'marketing_opt_out', label: 'Marketing Opt Out', synonyms: ['marketing opt out', 'opt out', 'optout', 'unsubscribed', 'do not email', 'no email', 'email opt out'] },
  { field: 'notes', label: 'Notes', synonyms: ['notes', 'note', 'comments', 'comment', 'remarks', 'description'] },
  { field: 'date', label: 'Date Added', synonyms: ['date', 'date added', 'created', 'created date', 'create valid date', 'created on', 'added'] },
];

/** Fields that may take several columns (their values are combined). */
export const MULTI_FIELDS = new Set<ContactField>(['types', 'lists', 'notes']);

export type TerritoryField = 'zip' | 'state' | 'county' | 'sales_rep';
export const TERRITORY_FIELDS: { field: TerritoryField; label: string; synonyms: string[] }[] = [
  { field: 'zip', label: 'ZIP', synonyms: ['zip', 'zip code', 'zipcode', 'postal code', 'postcode'] },
  { field: 'state', label: 'State', synonyms: ['state', 'st', 'province'] },
  { field: 'county', label: 'County', synonyms: ['county', 'county name'] },
  { field: 'sales_rep', label: 'Sales Rep', synonyms: ['sales rep', 'salesperson', 'rep', 'sales representative', 'initials'] },
];

/** Column index → field ('' = not imported). */
export type Mapping<F extends string = ContactField> = Record<string, F | ''>;

const norm = (s: string) => s.toLowerCase().replace(/\(\d+\)$/, '').replace(/[^a-z0-9]/g, '');

/** Matches each header to a field by its spelling. A field already taken is not given twice (except the multi-value ones). */
export function autoMatch<F extends string>(headers: string[], fields: { field: F; synonyms: string[] }[], multi: Set<string> = new Set()): Record<number, F | ''> {
  const out: Record<number, F | ''> = {};
  const taken = new Set<string>();
  headers.forEach((h, i) => {
    const n = norm(h);
    const hit = fields.find((f) => f.synonyms.some((s) => norm(s) === n) && (multi.has(f.field) || !taken.has(f.field)));
    out[i] = hit ? hit.field : '';
    if (hit) taken.add(hit.field);
  });
  return out;
}

/**
 * A saved mapping (preset) applied to a file: by header name, so the columns can be in another order.
 * Headers not in the preset fall back to matching by spelling.
 */
export function applyPreset<F extends string>(headers: string[], preset: Record<string, F | ''>, fields: { field: F; synonyms: string[] }[], multi: Set<string> = new Set()): Record<number, F | ''> {
  const auto = autoMatch(headers, fields, multi);
  const byName = new Map(Object.entries(preset).map(([h, f]) => [norm(h), f]));
  const out: Record<number, F | ''> = {};
  headers.forEach((h, i) => {
    out[i] = byName.has(norm(h)) ? (byName.get(norm(h)) as F | '') : auto[i];
  });
  return out;
}

/** The mapping to save as a preset: header name → field. */
export const presetFromMapping = <F extends string>(headers: string[], mapping: Record<number, F | ''>): Record<string, F | ''> =>
  Object.fromEntries(headers.map((h, i) => [h, mapping[i] ?? '']));
