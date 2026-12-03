// Reads an email signature (pasted as text) into contact fields.
//
// Signatures have no fixed layout, so this works by recognising each kind of line: the email
// address, web site, phone numbers (with their labels: cell, office, direct, fax, ext), the
// "City, ST 12345" line and the street above it; then the name (usually the first line), the
// title and the company from what is left. It never guesses silently: every field it fills is
// shown to the person before anything is saved, with the lines it could not place.
import { parsePhone, type PhoneFormat, DEFAULT_PHONE_FORMAT } from './phone';

export interface ParsedSignature {
  name: string;
  first_name: string;
  last_name: string;
  title: string;
  company: string;
  email: string;
  website: string;
  cell_phone: string;
  office_phone: string;
  office_ext: string;
  other_phone: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  /** Lines that were not used for any field (shown so nothing is lost). */
  unused: string[];
}

const STATES: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT',
  delaware: 'DE', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA',
  kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI',
  minnesota: 'MN', mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV',
  'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC',
  'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI',
  'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT',
  virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY',
  'district of columbia': 'DC', ontario: 'ON', quebec: 'QC',
};
export const STATE_CODES = new Set(Object.values(STATES));
const STATE_NAME = Object.keys(STATES).sort((a, b) => b.length - a.length).join('|');

const EMAIL = /[A-Z0-9._%+'-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const URL_RE = /\b((?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|biz|us|co|io|info|edu|gov|ca)(?:\/[^\s|]*)?)/i;
const PHONE = /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}\b(?:\s*(?:,|;)?\s*(?:x|ext\.?|extn\.?|extension|#)\s*:?\s*\d{1,6})?/gi;
const CITY_LINE = new RegExp(
  String.raw`^(?:(.*?),\s*)?([A-Za-z][A-Za-z .'-]*?),?\s+(` + `[A-Z]{2}|${STATE_NAME}` + String.raw`)\.?,?\s+(\d{5})(?:-\d{4})?(?:\s*,?\s*(?:USA|U\.S\.A\.|United States))?$`,
  'i',
);
const STREET = /^\s*(?:\d+[A-Z]?\s+\S|P\.?\s*O\.?\s*Box\b)/i;
const COMPANY_WORD = /\b(inc|llc|l\.l\.c|corp|corporation|co|company|ltd|limited|group|industries|industrial|plastics?|manufacturing|mfg|molding|moulding|packaging|products|systems|technologies|technology|solutions|enterprises|international|engineering|automotive|polymers?|extrusions?|containers?|holdings|partners|associates|services|america|usa|gmbh|s\.a|lp|llp|pllc|pc)\b\.?/i;
const TITLE_WORD = /\b(manager|director|engineer|president|vice|vp|ceo|cfo|coo|cto|owner|supervisor|buyer|purchasing|sales|account|executive|specialist|coordinator|lead|head|chief|officer|analyst|technician|superintendent|foreman|planner|administrator|assistant|representative|rep|consultant|controller|founder|partner|principal|maintenance|operations|plant|production|quality|procurement|sourcing|senior|sr|jr|associate)\b/i;
const NOISE = /^(?:-{2,}|_{2,}|thanks?(?: you)?[,!.]?|thank you[,!.]?|regards[,.]?|best(?: regards)?[,.]?|kind regards[,.]?|sincerely[,.]?|cheers[,.]?|sent from my .*|get outlook for .*|\[cid:.*\]|<image\d*\..*>|\[image.*\]|\[logo.*\])$/i;
const DISCLAIMER = /\b(confidential|intended recipient|privileged|disclaimer|virus|unsubscribe|this e-?mail|this message)\b/i;
const SOCIAL = /\b(linkedin|facebook|twitter|instagram|youtube|x\.com)\b/i;
const NAME_SUFFIX = /,?\s+(?:jr\.?|sr\.?|ii|iii|iv|pe|p\.e\.|phd|ph\.d\.|mba|cpa|pmp|esq\.?|cmrp|csp)$/i;

type PhoneKind = 'cell' | 'office' | 'fax' | 'other' | null;

function phoneKind(label: string): PhoneKind {
  const l = label.toLowerCase().replace(/[^a-z ]/g, ' ').trim();
  const last = l.split(/\s+/).pop() ?? '';
  if (/\b(fax|f)$/.test(last) || /\bfax\b/.test(l)) return 'fax';
  if (/^(c|m|cell|mobile|mob|cel|cellular)$/.test(last) || /\b(cell|mobile)\b/.test(l)) return 'cell';
  if (/^(o|p|t|d|w|ph|tel|phone|office|direct|main|work|desk|business|bus|dir)$/.test(last) || /\b(office|direct|main|phone|tel)\b/.test(l)) return 'office';
  if (/^(h|home|other|alt)$/.test(last)) return 'other';
  return null;
}

/** Splits the pasted text into meaningful lines (also splits "a | b | c" and "a • b"). */
function toLines(text: string): string[] {
  return text
    .replace(/\r/g, '')
    .replace(/mailto:/gi, '')
    .split('\n')
    .flatMap((l) => l.split(/\s+[|•·]\s+|\s{3,}|\t+/))
    // Icons read from a picture come through as stray symbols ("® 317-…", "& site.com"): drop them
    .map((l) => l.replace(/(^|\s)[^\w\s@.(+'"-]{1,2}(?=\s|$)/gu, ' '))
    // A logo or icon read as "[1]" in front of a line
    .map((l) => l.replace(/^\s*[[(|]\w{0,2}[\])|]\s+/, ''))
    // A lone "@" (an email icon) that is not part of an address
    .map((l) => l.replace(/(^|\s)@(?=\s|$)/g, ' '))
    // Spaced-out logo letters ("W R E N") become one word
    .map((l) => l.replace(/\b(?:[A-Za-z] ){2,}[A-Za-z]\b/g, (m) => m.replace(/ /g, '')))
    .map((l) => l.replace(/^[\s>*•·|-]+|[\s|]+$/g, '').replace(/\s+/g, ' ').trim())
    .filter((l) => l && !NOISE.test(l) && !(l.length > 90 && DISCLAIMER.test(l)));
}

/** "Tobin R. Vale, PE" → first Tobin, last Vale. */
export function splitName(full: string): { first: string; last: string } {
  const clean = full.replace(NAME_SUFFIX, '').replace(NAME_SUFFIX, '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
  if (clean.includes(',')) {
    const [last, first] = clean.split(',').map((s) => s.trim());
    if (first && last && !/\s/.test(last)) return { first: first.split(/\s+/)[0], last };
  }
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0) return { first: '', last: '' };
  if (words.length === 1) return { first: words[0], last: '' };
  return { first: words[0], last: words[words.length - 1] };
}

const looksLikeName = (l: string) => {
  const core = l.replace(NAME_SUFFIX, '').replace(NAME_SUFFIX, '');
  const words = core.split(/\s+/);
  return (
    words.length >= 2 && words.length <= 5 && /^[A-Za-zÀ-ÿ.'’ ,-]+$/.test(core) && !COMPANY_WORD.test(core) &&
    !TITLE_WORD.test(core) && words.every((w) => /^[A-ZÀ-Þ]/.test(w) || /^(de|van|von|der|la|le|da|di|del|mc|o')$/i.test(w))
  );
};

/** The web site's (or else the email domain's) name part, as written: "www.HittleLandscape.com" → "HittleLandscape". */
function domainBase(email: string, website: string): string {
  const site = website.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[./]/)[0] ?? '';
  if (site) return site;
  const domain = email.split('@')[1] ?? '';
  if (/^(gmail|yahoo|hotmail|outlook|aol|icloud|live|msn|comcast|att|sbcglobal|me)\./i.test(domain)) return '';
  return domain.split('.').slice(-2, -1)[0] ?? '';
}

/**
 * Company name from the web site or email domain, used only when no company line is found:
 * "acme-plastics.com" → "Acme Plastics"; "HittleLandscape.com" (capitals as written) → "Hittle Landscape".
 */
function companyFromDomain(email: string, website = ''): string {
  return domainBase(email, website)
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function parseSignature(text: string, format: PhoneFormat = DEFAULT_PHONE_FORMAT): ParsedSignature {
  const out: ParsedSignature = {
    name: '', first_name: '', last_name: '', title: '', company: '', email: '', website: '',
    cell_phone: '', office_phone: '', office_ext: '', other_phone: '', street: '', city: '', state: '', zip: '', unused: [],
  };
  const lines = toLines(text);
  const left: string[] = [];
  const unlabeled: { number: string; ext: string }[] = [];

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];

    // Email address
    const em = EMAIL.exec(line);
    if (em) {
      if (!out.email) out.email = em[0].toLowerCase();
      line = line.replace(em[0], ' ').replace(/^\s*(e-?mail|e)\s*[:.]?\s*/i, '').trim();
    }

    // Phone numbers, each with the label in front of it ("C: 614-…  O: 614-… x12")
    PHONE.lastIndex = 0;
    let pm: RegExpExecArray | null;
    let rest = '';
    let pos = 0;
    let foundPhone = false;
    while ((pm = PHONE.exec(line))) {
      foundPhone = true;
      const before = line.slice(pos, pm.index);
      const label = before.replace(/[:.\s-]+$/, '');
      rest += label.replace(/\b(cell|mobile|mob|office|direct|main|phone|tel|fax|work|desk|ph|[cmotdpfwh])\b\.?\s*:?/gi, ' ');
      pos = pm.index + pm[0].length;
      const p = parsePhone(pm[0], format);
      const kind = phoneKind(label);
      if (kind === 'fax') continue;
      if (kind === 'cell' && !out.cell_phone) out.cell_phone = p.number;
      else if (kind === 'office' && !out.office_phone) {
        out.office_phone = p.number;
        out.office_ext = p.ext;
      } else if (kind === 'other' && !out.other_phone) out.other_phone = p.ext ? `${p.number} x${p.ext}` : p.number;
      else if (kind === null) unlabeled.push(p);
      else if (!out.other_phone) out.other_phone = p.ext ? `${p.number} x${p.ext}` : p.number;
    }
    if (foundPhone) {
      line = (rest + ' ' + line.slice(pos)).replace(/\b(fax|f)\b\.?\s*:?/gi, ' ');
      // "Ext 12" on its own after a number belongs to the office phone
      const ext = /\b(?:x|ext\.?|extension)\s*:?\s*(\d{1,6})\b/i.exec(line);
      if (ext && out.office_phone && !out.office_ext) {
        out.office_ext = ext[1];
        line = line.replace(ext[0], ' ');
      }
      line = line.replace(/[\s:|,.-]+/g, ' ').trim();
      if (line.length <= 2) line = '';
    }

    // Web site (not social media)
    if (line && !em) {
      const um = URL_RE.exec(line);
      if (um && !SOCIAL.test(um[1]) && !/\s/.test(line.replace(/^(web|website|w|www)\s*[:.]\s*/i, '').replace(um[0], '').trim().slice(0, 1))) {
        if (!out.website) out.website = um[1].replace(/\/$/, '');
        line = line.replace(um[0], ' ').replace(/^\s*(web|website|w)\s*[:.]?\s*/i, '').trim();
      }
    }
    if (line && SOCIAL.test(line) && URL_RE.test(line)) line = '';

    // "City, ST 12345" (possibly with the street in front on the same line)
    if (line) {
      const cm = CITY_LINE.exec(line);
      const stateCode = cm ? (cm[3].length === 2 ? cm[3].toUpperCase() : STATES[cm[3].toLowerCase()]) : '';
      if (cm && stateCode && STATE_CODES.has(stateCode) && !out.zip) {
        let city = cm[2].trim();
        let street = (cm[1] ?? '').trim();
        // "5200 Crosswind Drive Columbus, OH" without a comma after the street can't be split; keep the street part
        if (!street && STREET.test(city)) {
          street = city;
          city = '';
        }
        out.city = city;
        out.state = stateCode;
        out.zip = cm[4];
        if (street) out.street = street;
        else if (left.length && STREET.test(left[left.length - 1])) out.street = left.pop()!;
        else if (left.length >= 2 && STREET.test(left[left.length - 2]) && /^(suite|ste|unit|bldg|building|floor|fl|#|room|rm|dept)\b/i.test(left[left.length - 1])) {
          const suite = left.pop()!;
          out.street = `${left.pop()!} ${suite}`;
        }
        line = '';
      }
    }
    if (line) left.push(line);
  }

  // Unlabeled numbers: the first is the office phone, the next the cell.
  for (const p of unlabeled) {
    if (!out.office_phone) {
      out.office_phone = p.number;
      out.office_ext = p.ext;
    } else if (!out.cell_phone && !p.ext) out.cell_phone = p.number;
    else if (!out.other_phone) out.other_phone = p.ext ? `${p.number} x${p.ext}` : p.number;
  }

  // A street line with no city line after it
  if (!out.street) {
    const i = left.findIndex((l) => STREET.test(l) && /\b(st|street|rd|road|ave|avenue|dr|drive|blvd|ln|lane|way|pkwy|parkway|ct|court|hwy|highway|pike|cir|circle|pl|place|box)\b\.?/i.test(l));
    if (i >= 0) out.street = left.splice(i, 1)[0];
  }

  // Name, title, company from what is left (in signature order).
  const nameIdx = left.findIndex(looksLikeName);
  if (nameIdx >= 0) {
    out.name = left.splice(nameIdx, 1)[0].replace(/,$/, '');
  } else if (left.length && !COMPANY_WORD.test(left[0]) && !TITLE_WORD.test(left[0]) && left[0].split(/\s+/).length <= 4) {
    out.name = left.shift()!;
  }
  // "Jane Smith, Purchasing Manager" on one line
  if (out.name.includes(',')) {
    const [n, ...t] = out.name.split(',');
    const tail = t.join(',').trim();
    if (TITLE_WORD.test(tail)) {
      out.name = n.trim();
      left.unshift(tail);
    }
  }
  // Logo pieces read from a picture ("WREN", "MOLDING") are parts of the web site name, not a company line
  const siteBase = domainBase(out.email, out.website).toLowerCase().replace(/[^a-z0-9]/g, '');
  // A line is a logo piece when every word of 3+ letters is part of the site name ("Ww REN" → "ren" in "wrenmolding")
  const logoPiece = (l: string) => {
    if (!siteBase) return false;
    const words = l.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const long = words.filter((w) => w.length >= 3);
    return words.length <= 3 && long.length >= 1 && long.every((w) => siteBase.includes(w)) && long.join('').length < siteBase.length;
  };
  const companyIdx = left.findIndex((l) => COMPANY_WORD.test(l) && !TITLE_WORD.test(l.replace(COMPANY_WORD, '')) && !logoPiece(l));
  if (companyIdx >= 0) out.company = left.splice(companyIdx, 1)[0];
  const titleIdx = left.findIndex((l) => TITLE_WORD.test(l));
  if (titleIdx >= 0) out.title = left.splice(titleIdx, 1)[0];
  // Title and company on one line: "Plant Manager, Acme Plastics Inc."
  if (out.title && !out.company) {
    const m = /^(.*?)\s*(?:,|\bat\b|@|\s-\s|\s–\s)\s*(.*\S.*)$/.exec(out.title);
    if (m && COMPANY_WORD.test(m[2])) {
      out.title = m[1].trim();
      out.company = m[2].trim();
    }
  }
  if (!out.company) {
    // A remaining short line right after the title/name is most likely the company
    const i = left.findIndex((l) => l.length <= 60 && !/\d{3}/.test(l));
    // A piece of a logo read from a picture ("ITTLE" of "HITTLE") is part of the web site name: use the site name
    const fragment = logoPiece;
    if (i >= 0 && left.length <= 2 && !fragment(left[i])) out.company = left.splice(i, 1)[0];
    else if (out.email || out.website) {
      out.company = companyFromDomain(out.email, out.website);
      for (let j = left.length - 1; j >= 0; j--) if (fragment(left[j])) left.splice(j, 1);
      // A logo word that finishes the name ("Hittle Landscape" + "LANDSCAPING" → "Hittle Landscaping")
      const words = out.company.split(' ');
      const lastWord = words[words.length - 1].toLowerCase();
      const j = left.findIndex((l) => /^[A-Za-z]+$/.test(l) && lastWord.length >= 5 && l.toLowerCase().startsWith(lastWord.slice(0, 5)) && l.toLowerCase() !== lastWord);
      if (j >= 0 && words.length > 1) {
        const w = left.splice(j, 1)[0].toLowerCase();
        words[words.length - 1] = w[0].toUpperCase() + w.slice(1);
        out.company = words.join(' ');
      }
    }
  }
  if (!out.title && left.length === 1 && left[0].length <= 60 && out.name) out.title = left.shift()!;


  // "JOHN Q. SAMPLE" → "John Q. Sample"
  if (out.name && out.name === out.name.toUpperCase() && /[A-Z]{2}/.test(out.name)) {
    out.name = out.name.toLowerCase().replace(/(^|[\s'’-])([a-zà-þ])/g, (_m, a: string, b: string) => a + b.toUpperCase()).replace(/\b(Ii|Iii|Iv|Pe|Phd|Mba|Cpa|Pmp|Jr|Sr)\b/g, (x) => (x.length <= 3 && !/^(Jr|Sr)$/.test(x) ? x.toUpperCase() : x));
  }
  const names = splitName(out.name);
  out.first_name = names.first;
  out.last_name = names.last;
  out.unused = left;
  return out;
}
