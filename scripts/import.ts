// Imports a Contact Database export into a database file and prints the report.
//   npx tsx scripts/import.ts <export.zip or folder> <contacts.db>
import { openDatabase } from '../src/core/db';
import { readExport } from '../src/core/import/readExport';
import { importAccessExport, reportText } from '../src/core/import/importAccess';

const [source, file] = process.argv.slice(2);
if (!source || !file) {
  console.error('Usage: npx tsx scripts/import.ts <export.zip or folder> <contacts.db>');
  process.exit(2);
}
const db = openDatabase(file);
console.log(reportText(importAccessExport(db, readExport(source), source), source));
