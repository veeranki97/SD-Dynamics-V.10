/**
 * P2 / Phase 3 — 30 / 60 / 90-day Cash-Flow Forecast Engine (pure, paise-safe).
 */

const toPaise = (n) => Math.round((Number(n) || 0) * 100);
const fromPaise = (p) => Math.round(p) / 100;

function parseDay(s) {
  if (!s) return null;
  const d = new Date(String(s).slice(0, 10) + 'T12:00:00');
  return Number.isNaN(d.getTime()) ? null : d;
}

export function buildCashFlowForecast({
  openingBalance = 0,
  bills = [],
  purchaseBills = [],
  recurringOutflows = [],
  today = new Date(),
  buckets = [30, 60, 90],
} = {}) {
  const start = new Date(today);
  start.setHours(12, 0, 0, 0);
  const openPaise = toPaise(openingBalance);

  const items = [];
  for (const b of bills) {
    if (!b || b.deleted || b.isDeleted) continue;
    const st = String(b.status || '').toLowerCase();
    if (st === 'cancelled' || st === 'paid' || st === 'converted') continue;
    const t = String(b.invoiceType || b.data?.invoiceType || 'tax-invoice').toLowerCase();
    if (/quotation|estimate|proforma|challan|credit/.test(t)) continue;
    const total = toPaise(b.totalAmount ?? b.data?.totals?.total ?? 0);
    const paid = toPaise(b.paidAmount ?? 0);
    const due = Math.max(0, total - paid);
    if (due <= 0) continue;
    const d = parseDay(b.dueDate || b.data?.details?.dueDate || b.invoiceDate || b.data?.details?.invoiceDate) || start;
    const daysOut = Math.max(0, Math.round((d - start) / 86400000));
    items.push({ kind: 'inflow', ref: b.invoiceNumber || b.id, daysOut, paise: due });
  }

  for (const pb of purchaseBills) {
    if (!pb || pb.deleted || pb.isDeleted) continue;
    const st = String(pb.status || '').toLowerCase();
    if (st === 'cancelled' || st === 'paid') continue;
    const total = toPaise(pb.totalAmount ?? pb.amount ?? 0);
    const paid = toPaise(pb.paidAmount ?? 0);
    const due = Math.max(0, total - paid);
    if (due <= 0) continue;
    const d = parseDay(pb.dueDate || pb.billDate || pb.date) || start;
    const daysOut = Math.max(0, Math.round((d - start) / 86400000));
    items.push({ kind: 'outflow', ref: pb.billNumber || pb.id, daysOut, paise: due });
  }

  for (const r of recurringOutflows) {
    if (!r) continue;
    const p = toPaise(r.amount || 0);
    if (p <= 0) continue;
    const d = parseDay(r.nextDueDate || r.date) || start;
    const daysOut = Math.max(0, Math.round((d - start) / 86400000));
    items.push({ kind: 'outflow', ref: r.label || r.id || 'recurring', daysOut, paise: p });
  }

  const horizonResults = buckets.map((days) => {
    let inflowP = 0;
    let outflowP = 0;
    for (const it of items) {
      if (it.daysOut <= days) {
        if (it.kind === 'inflow') inflowP += it.paise;
        else outflowP += it.paise;
      }
    }
    const closingP = openPaise + inflowP - outflowP;
    return {
      horizonDays: days,
      inflows: fromPaise(inflowP),
      outflows: fromPaise(outflowP),
      netCashFlow: fromPaise(inflowP - outflowP),
      projectedClosing: fromPaise(closingP),
      shortfall: closingP < 0 ? fromPaise(-closingP) : 0,
    };
  });

  const minClosing = horizonResults.reduce((min, h) => Math.min(min, h.projectedClosing), fromPaise(openPaise));
  return {
    openingBalance: fromPaise(openPaise),
    horizons: horizonResults,
    minProjectedBalance: minClosing,
    hasLiquidityRisk: minClosing < 0,
  };
}
