// Phone numbers: whatever way they are typed or pasted ("614.578.0434", "+1 (614) 578-0434 x12",
// "6145780434", "614-578-0434 ext. 12"), they are stored in one format chosen in Settings.

export type PhoneFormat = 'dashes' | 'parens' | 'dots';
export const PHONE_FORMATS: { value: PhoneFormat; example: string }[] = [
  { value: 'dashes', example: '614-578-0434' },
  { value: 'parens', example: '(614) 578-0434' },
  { value: 'dots', example: '614.578.0434' },
];
export const DEFAULT_PHONE_FORMAT: PhoneFormat = 'dashes';

export interface ParsedPhone {
  /** The number in the chosen format, or the original text (trimmed) when it is not a US number. */
  number: string;
  /** Extension digits, '' if none. */
  ext: string;
  /** False when the text is not a 10-digit US/Canada number (it is then kept as typed). */
  valid: boolean;
}

const EXT = /\s*(?:,|;)?\s*(?:#|x|ext\.?|extn\.?|extension)\s*:?\s*(\d{1,6})\s*$/i;

export function formatDigits(d: string, format: PhoneFormat): string {
  const [a, b, c] = [d.slice(0, 3), d.slice(3, 6), d.slice(6)];
  if (format === 'parens') return `(${a}) ${b}-${c}`;
  if (format === 'dots') return `${a}.${b}.${c}`;
  return `${a}-${b}-${c}`;
}

/** Reads one phone number in any common form. */
export function parsePhone(text: string | null | undefined, format: PhoneFormat = DEFAULT_PHONE_FORMAT): ParsedPhone {
  // A label in front ("Cell: ", "o. ", "Direct ") is dropped.
  let s = String(text ?? '').trim().replace(/^[a-z][a-z .]{0,14}?[:.]?\s+(?=[+(\d])/i, '');
  if (!s) return { number: '', ext: '', valid: true };
  let ext = '';
  const m = EXT.exec(s);
  if (m) {
    ext = m[1];
    s = s.slice(0, m.index).trim();
  }
  // Letters other than an extension marker mean this is not just a number: keep it as typed.
  const digits = s.replace(/\D/g, '');
  const international = /^\s*\+\s*[02-9]/.test(s) || /^\s*00/.test(s);
  let d = digits;
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  if (!international && d.length === 10 && !/[a-wyz]/i.test(s) && /^[2-9]/.test(d)) {
    return { number: formatDigits(d, format), ext, valid: true };
  }
  const original = String(text ?? '').trim().replace(/\s+/g, ' ');
  // Only punctuation ("-", "()") means no number.
  if (!/[a-z0-9]/i.test(original)) return { number: '', ext: '', valid: true };
  return { number: original, ext: '', valid: digits.length === 0 };
}

/** Formats a phone for a field without its own extension box (the extension is kept as " x123"). */
export function normalizePhone(text: string | null | undefined, format: PhoneFormat = DEFAULT_PHONE_FORMAT): string {
  const p = parsePhone(text, format);
  return p.ext ? `${p.number} x${p.ext}` : p.number;
}
