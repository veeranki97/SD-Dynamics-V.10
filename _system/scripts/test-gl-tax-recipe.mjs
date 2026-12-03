/** Smoke test: cess/UTGST/TCS post to tax accounts, not round-off */
import { linesTaxInvoice } from '../src/utils/glRecipes.js';
import { DEFAULT_GL_MAP } from '../src/utils/coaSeed.js';

const meta = { glMap: { ...DEFAULT_GL_MAP } };
const assert = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };

const bill = {
  id: 't1',
  invoiceNumber: 'SD/TEST/1',
  clientName: 'A',
  totalAmount: 11890,
  data: {
    totals: {
      subTotal: 10000,
      taxable: 10000,
      cgst: 0, sgst: 0, igst: 1800, cess: 90, utgst: 0, tcs: 0,
      totalTax: 1890, grandTotal: 11890,
    },
  },
};
const lines = linesTaxInvoice(bill, meta);
assert(lines.some((l) => l.accountId === DEFAULT_GL_MAP.outputIgst && l.credit === 1800), 'igst');
assert(lines.some((l) => l.accountId === DEFAULT_GL_MAP.outputCess && l.credit === 90), 'cess');
assert(!lines.some((l) => l.accountId === DEFAULT_GL_MAP.roundOff && ((l.credit||0)+(l.debit||0)) > 1), 'no big roundoff');

// TCS on top of GST: receivable = taxable + GST + TCS
const bill2 = {
  id: 't2', totalAmount: 125080, clientName: 'B',
  data: {
    totals: {
      subTotal: 100000, taxable: 100000,
      cgst: 9000, sgst: 9000, igst: 0, tcs: 7080,
      totalTax: 18000, grandTotal: 125080,
    },
  },
};
const lines2 = linesTaxInvoice(bill2, meta);
assert(lines2.some((l) => l.accountId === DEFAULT_GL_MAP.tcsPayable && l.credit === 7080), 'tcs payable');
assert(lines2.some((l) => l.accountId === DEFAULT_GL_MAP.revenue && l.credit === 100000), 'revenue not inflated by tcs');

let threw = false;
try {
  linesTaxInvoice({
    id: 'bad', totalAmount: 10000,
    data: { totals: { subTotal: 10000, taxable: 10000, igst: 0, totalTax: 0, grandTotal: 10000, cess: 500 } },
  }, meta);
} catch (e) {
  threw = e.code === 'gl-balance-exceeds-roundoff';
}
assert(threw, 'large imbalance must throw');
console.log('OK gl tax recipe tests passed');
