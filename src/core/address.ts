// Address check: looks up the county (and the post office's spelling of the city and state) from
// the street address with the US Census Bureau geocoder (free, no account or key). County lines
// come from the Census, so a ZIP code that crosses county lines is not a problem. When the Census
// cannot match the address, the ZIP code's county from the territory table is offered instead.
//
// The lookup runs in the main process (Node's fetch); the core only parses the reply, so it can be
// tested with a recorded reply.
import type { DB } from './db';
import { salesTerritoriesOn } from './settings';
import { countyForZip, repForCounty, repsForCounty, titleCounty } from './territories';

export const CENSUS_URL = 'https://geocoding.geo.census.gov/geocoder/geographies/address';

export interface AddressInput { street: string; city: string; state: string; zip: string }

export interface AddressResult {
  /** 'census' = matched by the Census; 'zip' = only the ZIP code's county (address not matched); 'none' = nothing found */
  source: 'census' | 'zip' | 'none';
  matchedAddress: string;
  city: string;
  state: string;
  zip: string;
  county: string;
  salesRep: string;
  /** When the county is covered by more than one rep, or not at all. */
  repNote: string;
  message: string;
}

export function censusUrl(a: AddressInput): string {
  const q = new URLSearchParams({ street: a.street.trim(), benchmark: 'Public_AR_Current', vintage: 'Current_Current', layers: 'Counties', format: 'json' });
  if (a.city.trim()) q.set('city', a.city.trim());
  if (a.state.trim()) q.set('state', a.state.trim());
  if (a.zip.trim()) q.set('zip', a.zip.trim().slice(0, 5));
  return `${CENSUS_URL}?${q}`;
}

interface CensusReply {
  result?: {
    addressMatches?: {
      matchedAddress?: string;
      addressComponents?: { city?: string; state?: string; zip?: string };
      geographies?: Record<string, { BASENAME?: string; NAME?: string }[]>;
    }[];
  };
}

const titleCity = (c: string) => c.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());

function withRep(db: DB, r: Omit<AddressResult, 'salesRep' | 'repNote'>): AddressResult {
  if (!salesTerritoriesOn(db)) return { ...r, salesRep: '', repNote: '' };
  const reps = r.county ? repsForCounty(db, r.state, r.county) : [];
  const salesRep = reps.length === 1 ? reps[0] : (repForCounty(db, r.state, r.county) ?? '');
  const repNote = !r.county ? '' : reps.length === 0 ? `No sales rep is set for ${r.county} County, ${r.state}.` : reps.length > 1 ? `${r.county} County, ${r.state} is covered by ${reps.join(' and ')}: choose one.` : '';
  return { ...r, salesRep, repNote };
}

/** Turns the Census reply (or a failed lookup) into what the screen offers to fill in. */
export function interpretCensus(db: DB, input: AddressInput, reply: unknown, error?: string): AddressResult {
  const m = (reply as CensusReply | null)?.result?.addressMatches?.[0];
  const county = m?.geographies?.Counties?.[0];
  if (m && county) {
    const c = m.addressComponents ?? {};
    return withRep(db, {
      source: 'census',
      matchedAddress: m.matchedAddress ?? '',
      city: c.city ? titleCity(c.city) : input.city,
      state: (c.state ?? input.state).toUpperCase(),
      zip: c.zip ?? input.zip,
      county: county.BASENAME ?? (county.NAME ?? '').replace(/\s+County$/i, ''),
      message: `Address found: ${m.matchedAddress ?? ''}`,
    });
  }
  const z = countyForZip(db, input.zip);
  if (z) {
    return withRep(db, {
      source: 'zip',
      matchedAddress: '',
      city: input.city,
      state: z.state,
      zip: input.zip,
      county: titleCounty(z.county),
      message: `${error ? `The address lookup failed (${error}).` : 'The Census could not match this street address.'} County taken from the ZIP code instead: check it if this ZIP crosses county lines.`,
    });
  }
  return withRep(db, {
    source: 'none', matchedAddress: '', city: input.city, state: input.state, zip: input.zip, county: '',
    message: error ? `The address lookup failed (${error}), and the ZIP code is not in the territory list.` : 'The address could not be matched and the ZIP code is not in the territory list. Check the street and ZIP.',
  });
}

/** Calls the Census (fetch is passed in so tests can replace it). */
export async function lookupAddress(db: DB, input: AddressInput, fetchFn: typeof fetch = fetch): Promise<AddressResult> {
  if (!input.street.trim() || (!input.zip.trim() && !(input.city.trim() && input.state.trim()))) {
    return interpretCensus(db, input, null, 'enter the street and the ZIP code (or city and state) first');
  }
  try {
    const res = await fetchFn(censusUrl(input), { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return interpretCensus(db, input, null, `the Census service answered ${res.status}`);
    return interpretCensus(db, input, await res.json());
  } catch (err) {
    const msg = err instanceof Error && err.name === 'TimeoutError' ? 'no answer within 15 seconds' : 'no internet connection?';
    return interpretCensus(db, input, null, msg);
  }
}
