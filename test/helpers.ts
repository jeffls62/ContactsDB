import { openDatabase } from '../src/core/db';
import { loadSampleData } from '../src/core/sample';

/** A fresh in-memory database loaded with the made-up sample data. */
export function sampleDb() {
  const db = openDatabase(':memory:');
  const report = loadSampleData(db);
  return { db, report };
}
