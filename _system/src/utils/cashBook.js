import { toCsvLine } from '../utils.js';
import { fromPaise, toPaise } from './glPosting.js';

// Resolve posted lines by chart identity before considering legacy labels.
export function cashBookAccountLookup(accounts) {
  const byId = new Map();
  const byCode = new Map();
  const byName = new Map();
  accounts.forEach(a => {
    if (!/^(cash|bank)$/i.test(a.accountType) && !/^(1100|1210)$/.test(a.code)) return;
    if (a.id) byId.set(String(a.id), a);
    if (a.code) byCode.set(String(a.code), a);
    if (a.name) byName.set(a.name.toLowerCase(), a);
  });
  return e => {
    const id = String(e.accountId || '');
    const name = String(e.accountName || e.account || '').trim();
    const code = String(e.accountCode || name.match(/^(\d+)\s*[—-]/)?.[1] || '').trim();
    const account = byId.get(id) || byCode.get(code || id) || (!id && !code && byName.get(name.toLowerCase()));
    if (account) return account;
    if (/\b(charge|fee|interest|commission|loan|overdraft)\b/i.test(name)) return null;
    // Legacy journals can have only a short name, with no chart ID or code.
    const cash = /^(cash|cash-in-hand|petty cash)$/i.test(name) || /^(acc_cash|acc_1100)$/.test(id);
    const bank = /^(bank|primary operating bank|cash\/bank)$/i.test(name) || /^(acc_bank|acc_1210)$/.test(id);
    const legacy = code || (cash ? '1100' : bank ? '1210' : '');
    if (legacy !== '1100' && legacy !== '1210') return null;
    if (id && !/^(acc_cash|acc_bank|acc_1100|acc_1210|1100|1210)$/.test(id)) return { id, name };
    return byCode.get(legacy) || { id: 'acc_' + legacy, name: name || (legacy === '1100' ? 'Cash' : 'Bank') };
  };
}

// The saved manual opening is for the combined book. A single account
// carries its own posted history, including any GL opening entries.
export function cashBookWindow(entries, { accountId, from, to, ob, obDate }) {
  let balance = accountId ? 0 : toPaise(ob);
  let opening = balance;
  const rows = [];
  for (const entry of entries) {
    if (accountId && entry.accountId !== accountId) continue;
    if (!accountId && obDate && entry.date && entry.date < obDate) continue;
    if (to && entry.date > to) break; // entries are chronological
    balance += toPaise(entry.inflow) - toPaise(entry.outflow);
    if (from && entry.date < from) {
      opening = balance;
      continue;
    }
    rows.push({ ...entry, balance: fromPaise(balance) });
  }
  return { rows, opening: fromPaise(opening), closing: fromPaise(balance) };
}

// Journal dates are calendar dates. Parsing UTC midnight shifts the day in some time zones.
const bookDate = date => date.split('-').reverse().join('-');

export function cashBookCsv(rows, from, to) {
  const lines = [toCsvLine([
    'Date', 'Voucher / Ref No', 'Account / Ledger', 'Particulars / Narration',
    'Debit (₹)', 'Credit (₹)', 'Running Balance (₹)',
  ])];
  for (const row of rows) {
    lines.push(toCsvLine([
      bookDate(row.date), row.ref, row.account, row.narration || row.name,
      row.inflow.toFixed(2), row.outflow.toFixed(2), row.balance.toFixed(2),
    ]));
  }
  return {
    filename: `CashBook_${bookDate(from || rows[0].date)}_to_${bookDate(to || rows.at(-1).date)}.csv`,
    text: '\uFEFF' + lines.join('\r\n') + '\r\n',
  };
}
