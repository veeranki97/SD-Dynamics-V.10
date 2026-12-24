/**
 * P2 ERP — PO – GRN – Vendor Bill 3-Way Match Helper (pure, integer-paise safe).
 */

const toPaise = (n) => Math.round((Number(n) || 0) * 100);
const normSku = (it) => String(it?.sku || it?.code || it?.hsn || it?.name || it?.description || '').trim().toLowerCase();

function aggregateLines(items = []) {
  const map = new Map();
  for (const it of items) {
    if (!it) continue;
    const k = normSku(it);
    if (!k) continue;
    const qty = Number(it.quantity ?? it.qty ?? it.receivedQty ?? 0) || 0;
    const rate = Number(it.rate ?? it.unitPrice ?? 0) || 0;
    const amt = toPaise(it.amount != null ? it.amount : qty * rate);
    const prev = map.get(k) || { key: k, label: it.name || it.description || k, qty: 0, rate, amountPaise: 0 };
    prev.qty += qty;
    if (rate > 0) prev.rate = rate;
    prev.amountPaise += amt;
    map.set(k, prev);
  }
  return map;
}

/**
 * Match Purchase Order (PO), Goods Receipt Note (GRN), and Vendor Purchase Bill.
 * @returns {{ status: string, matched: boolean, issues: object[], lines: object[] }}
 */
export function matchPoGrnBill(po, grn, bill, { qtyTol = 0.001, amountTolPaise = 100 } = {}) {
  const issues = [];
  if (!grn || !Array.isArray(grn.items) || grn.items.length === 0) {
    issues.push({ code: 'missing_grn', message: 'No GRN recorded for this PO/Bill.' });
  }
  const poMap = aggregateLines(po?.items || []);
  const grnMap = aggregateLines(grn?.items || []);
  const billMap = aggregateLines(bill?.items || []);
  const allKeys = new Set([...poMap.keys(), ...grnMap.keys(), ...billMap.keys()]);
  const lines = [];

  for (const k of allKeys) {
    const p = poMap.get(k) || null;
    const g = grnMap.get(k) || null;
    const b = billMap.get(k) || null;
    const lineIssues = [];

    if (b && p && b.qty > p.qty + qtyTol) {
      lineIssues.push('qty_exceeds_po');
      issues.push({ code: 'qty_mismatch', item: k, message: `Billed qty (${b.qty}) exceeds PO qty (${p.qty})` });
    }
    if (b && g && b.qty > g.qty + qtyTol) {
      lineIssues.push('qty_exceeds_grn');
      issues.push({ code: 'qty_mismatch', item: k, message: `Billed qty (${b.qty}) exceeds GRN received qty (${g.qty})` });
    }
    if (b && p && Math.abs(toPaise(b.rate) - toPaise(p.rate)) > amountTolPaise) {
      lineIssues.push('rate_mismatch');
      issues.push({ code: 'rate_mismatch', item: k, message: `Billed rate (₹${b.rate}) differs from PO rate (₹${p.rate})` });
    }
    if (b && p && b.amountPaise - p.amountPaise > amountTolPaise) {
      lineIssues.push('amount_mismatch');
      issues.push({ code: 'amount_mismatch', item: k, message: `Billed amount (₹${(b.amountPaise / 100).toFixed(2)}) exceeds PO amount (₹${(p.amountPaise / 100).toFixed(2)})` });
    }

    lines.push({
      key: k,
      label: b?.label || g?.label || p?.label || k,
      poQty: p?.qty ?? 0,
      grnQty: g?.qty ?? 0,
      billQty: b?.qty ?? 0,
      poRate: p?.rate ?? 0,
      billRate: b?.rate ?? 0,
      issues: lineIssues,
    });
  }

  const matched = issues.length === 0;
  const status = matched
    ? 'matched'
    : issues.some((i) => i.code === 'missing_grn') && issues.length === 1
      ? 'missing_grn'
      : issues[0].code;

  return { status, matched, issues, lines };
}
