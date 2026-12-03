// Sales rep by county (the "Sales Rep by County" table from Access): state + county → salesperson,
// plus each ZIP code's county as a fallback when the address cannot be looked up.
import type { DB } from './db';
import { activeInitials, checkRep } from './salespeople';

/** "St. Joseph County", "Saint Joseph", "ST JOSEPH" and "StJoseph" all compare as "stjoseph"; "La Porte" = "LaPorte". */
const normCounty = (c: string) =>
  c.trim().replace(/\s+(county|parish|borough)$/i, '').replace(/^saint\b/i, 'St').replace(/[.\s'-]/g, '').toLowerCase();
const SQL_COUNTY = `lower(replace(replace(replace(replace(county, '.', ''), ' ', ''), '''', ''), '-', ''))`;

/** The salesperson for a county ("Boone", "BOONE", "Boone County" all match). Null when not covered or covered by several reps. */
export function repForCounty(db: DB, state: string, county: string): string | null {
  if (!state.trim() || !county.trim()) return null;
  const rows = db
    .prepare(`SELECT DISTINCT sales_rep FROM territories WHERE state = ? COLLATE NOCASE AND ${SQL_COUNTY} = ? AND sales_rep <> ''`)
    .all(state.trim(), normCounty(county)) as { sales_rep: string }[];
  return rows.length === 1 ? rows[0].sales_rep : null;
}

/** All reps that cover a county (more than one means the territory table needs a decision). */
export function repsForCounty(db: DB, state: string, county: string): string[] {
  return (
    db
      .prepare(`SELECT DISTINCT sales_rep FROM territories WHERE state = ? COLLATE NOCASE AND ${SQL_COUNTY} = ? AND sales_rep <> '' ORDER BY sales_rep`)
      .all(state.trim(), normCounty(county)) as { sales_rep: string }[]
  ).map((r) => r.sales_rep);
}

/** The county for a ZIP code from the territory table (only when the table gives exactly one). */
export function countyForZip(db: DB, zip: string): { state: string; county: string } | null {
  const z = zip.trim().slice(0, 5);
  if (!/^\d{5}$/.test(z)) return null;
  const rows = db.prepare('SELECT DISTINCT state, county FROM territories WHERE zip = ?').all(z) as { state: string; county: string }[];
  return rows.length === 1 ? rows[0] : null;
}

/** Title case for display: "ADAMS" → "Adams", "MCCRACKEN" → "McCracken", "ST JOSEPH" → "St Joseph". */
export function titleCounty(c: string): string {
  return c
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\bMc([a-z])/g, (_m, l: string) => `Mc${l.toUpperCase()}`)
    .replace(/\bDe([a-z])/g, (_m, l: string) => (c.toUpperCase().includes('DEKALB') || c.toUpperCase().includes('DEWITT') ? `De${l.toUpperCase()}` : `De${l}`));
}

/** Active salespeople's initials (for the Sales Rep boxes and filters). */
export function listReps(db: DB): string[] {
  return activeInitials(db);
}

export interface TerritoryRow { id: number; zip: string; state: string; county: string; sales_rep: string }

export function listTerritories(db: DB, search = ''): TerritoryRow[] {
  const s = search.trim();
  if (!s) return db.prepare('SELECT id, zip, state, county, sales_rep FROM territories ORDER BY state, county, zip LIMIT 500').all() as TerritoryRow[];
  return db
    .prepare(`SELECT id, zip, state, county, sales_rep FROM territories WHERE zip LIKE ? OR county LIKE ? OR state = ? COLLATE NOCASE OR sales_rep = ? COLLATE NOCASE ORDER BY state, county, zip LIMIT 500`)
    .all(`${s}%`, `%${s}%`, s, s) as TerritoryRow[];
}

/** Changes the salesperson for every ZIP of a county (how territories are reassigned). */
export function setCountyRep(db: DB, state: string, county: string, rep: string): number {
  return db.prepare(`UPDATE territories SET sales_rep = ? WHERE state = ? COLLATE NOCASE AND ${SQL_COUNTY} = ?`).run(checkRep(db, rep), state.trim(), normCounty(county)).changes;
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** The county in the territory list that a misspelled or cut-off name most likely means ("StJoeseph" → St Joseph, "Hamil" → Hamilton), or null. */
export function closestCounty(db: DB, state: string, county: string): string | null {
  const want = normCounty(county);
  if (want.length < 3) return null;
  const counties = (db.prepare('SELECT DISTINCT county FROM territories WHERE state = ? COLLATE NOCASE').all(state.trim()) as { county: string }[]).map((r) => r.county);
  let best: { name: string; score: number } | null = null;
  for (const name of counties) {
    const n = normCounty(name);
    const score = n.startsWith(want) ? 0.5 : editDistance(want, n);
    if (score <= Math.max(1, Math.floor(n.length / 4)) && (!best || score < best.score)) best = { name, score };
  }
  return best ? titleCounty(best.name) : null;
}
