// v1.10.66 (#63) — CSV export safety.
//
// Run: `node scripts/csv-test.mjs`
//
// A cell that starts with = + - @ (or a tab / carriage return) is executed as
// a formula when the CSV is opened in Excel, LibreOffice or Google Sheets. The
// exports in Expenses, Purchases and GST Returns wrote such text raw, so a
// client or item name could plant a live formula in someone's ledger.
//
// The other half matters just as much: amounts must come out untouched, or
// the fix breaks every sum a user runs over an exported column.

import { cashBookAccountLookup, cashBookCsv, cashBookWindow } from '../src/utils/cashBook.js';
import { toCsvCell, toCsvLine } from '../src/utils.js';

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  if (actual === expected) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}\n     expected: ${JSON.stringify(expected)}\n     actual:   ${JSON.stringify(actual)}`); }
}

console.log('\n[#63] Formula-like text is written as plain text');
eq(toCsvCell('=HYPERLINK("http://evil.example","Invoice")'),
  `"'=HYPERLINK(""http://evil.example"",""Invoice"")"`,
  'leading = gets an apostrophe, and its quotes are still escaped');
eq(toCsvCell("=cmd|' /C calc'!A0"), "'=cmd|' /C calc'!A0", 'DDE command payload');
eq(toCsvCell('+91 98765 43210'), "'+91 98765 43210", 'leading + (a phone number) stays text');
eq(toCsvCell('@SUM(A1:A9)'), "'@SUM(A1:A9)", 'leading @');
eq(toCsvCell('-2+3'), "'-2+3", 'leading - followed by an expression');
eq(toCsvCell('\t=1+1'), "'\t=1+1", 'leading tab');
eq(toCsvCell('\r=1+1'), `"'\r=1+1"`, 'leading carriage return');

console.log('\n[#63] Real data is left intact');
eq(toCsvCell(-500), '-500', 'negative number');
eq(toCsvCell('-500.00'), '-500.00', 'negative amount string, as toFixed(2) produces');
eq(toCsvCell(1234.5), '1234.5', 'positive number');
eq(toCsvCell(0), '0', 'zero');
eq(toCsvCell('-'), '-', 'a lone dash placeholder');
eq(toCsvCell('Acme Traders'), 'Acme Traders', 'plain text');
eq(toCsvCell('03AAAAA1111A1Z1'), '03AAAAA1111A1Z1', 'GSTIN');
eq(toCsvCell(null), '', 'null');
eq(toCsvCell(undefined), '', 'undefined');

console.log('\n[#63] Quoting still works');
eq(toCsvCell('Mehta, Sons'), '"Mehta, Sons"', 'comma');
eq(toCsvCell('6" pipe'), '"6"" pipe"', 'double quote');
eq(toCsvCell('line one\nline two'), '"line one\nline two"', 'a line break cannot split the row');
eq(toCsvLine(['=1', 'Acme', -20, '']), "'=1,Acme,-20,", 'toCsvLine escapes every cell');

console.log('\n[#41] Cash Book and Day Book share account and date selection');
const lookup = cashBookAccountLookup([
  { id: 'cash', code: '1100', name: 'Cash' },
  { id: 'east', code: '1215', name: 'East Bank', accountType: 'bank' },
  { id: 'west', code: '1216', name: 'West Bank', accountType: 'bank' },
]);
eq(lookup({ account: 'Cash-in-Hand' }).id, 'cash', 'legacy cash label maps to the cash account');
eq(lookup({ account: '1215 — East Bank' }).id, 'east', 'coded ledger name resolves to a bank');
eq(lookup({ accountId: 'west', account: 'Bank' }).id, 'west', 'specific bank ID wins');
eq(lookup({ account: 'Bank charges' }), null, 'bank charges are not cash movements');

const day = '2026-12-25';
const entries = [
  { date: '2026-12-24', accountId: 'cash', account: 'Cash', ref: 'C1', inflow: 100, outflow: 0 },
  { date: day, accountId: 'east', account: 'East Bank', ref: 'B1', inflow: 40, outflow: 0 },
  { date: day, accountId: 'cash', account: 'Cash', ref: 'C2', narration: 'Bolts, 3"', inflow: 0, outflow: 12.50 },
];
const range = { from: day, to: day };
const cash = cashBookWindow(entries, { ...range, accountId: 'cash', ob: 55, obDate: day });
eq(cash.opening, 100, 'prior cash carries forward without the combined manual opening');
eq(cash.closing, 87.50, 'bank inflow does not change cash');
const file = cashBookCsv(cash.rows, day, day);
eq(file.filename, 'CashBook_25-12-2026_to_25-12-2026.csv', 'filename uses selected dates');
eq(file.text.split('\r\n').slice(1).join(''), '25-12-2026,C2,Cash,"Bolts, 3""",0.00,12.50,87.50', 'cash CSV has one correctly quoted row');
const daily = cashBookWindow(entries, range);
eq(daily.rows.map(r => r.ref).join(','), 'B1,C2', 'day view excludes yesterday in both exports');
eq(daily.closing, 127.50, 'combined balance includes yesterday');
eq(cashBookWindow(entries, { ...range, ob: 55, obDate: day }).closing, 82.50, 'combined opening replaces earlier history');
eq(cashBookWindow(entries, { from: '2026-12-26' }).opening, 127.50, 'empty range keeps its opening');
eq(cashBookWindow(entries, { to: '2026-12-24' }).closing, 100, 'entries after the end date are excluded');

console.log('\n────────────────────────────────────────');
console.log(`Passed: ${passed}   Failed: ${failed}`);
if (failed) process.exit(1);
