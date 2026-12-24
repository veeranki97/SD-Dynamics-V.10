import assert from 'node:assert/strict';
import { checkIrnCancellationWindow, checkEwbCancellationWindow } from '../src/utils/einvoiceBuild.js';
import { calculateProfessionalTax, calculateGratuity, calculateFullAndFinal } from '../src/utils/hrmCompliance.js';
import { matchPoGrnBill } from '../src/utils/threeWayMatch.js';
import { buildCashFlowForecast } from '../src/utils/cashFlowForecast.js';

let passed = 0;
const ok = (name, fn) => { fn(); passed++; console.log('  ✓ ' + name); };

console.log('\n--- Testing P0-P2 Upgrades (v2.5.15) ---');

ok('IRN cancel allowed within 24h', () => {
  const r = checkIrnCancellationWindow('2026-12-24T10:00:00Z', new Date('2026-12-24T22:00:00Z'));
  assert.equal(r.allowed, true);
  assert.equal(r.hoursElapsed, 12);
});

ok('IRN cancel blocked after 24h (suggests Credit Note)', () => {
  const r = checkIrnCancellationWindow('2026-12-22T10:00:00Z', new Date('2026-12-24T10:01:00Z'));
  assert.equal(r.allowed, false);
  assert.equal(r.reason, 'window-expired-issue-credit-note');
});

ok('EWB cancel blocked when goods verified in transit', () => {
  const r = checkEwbCancellationWindow('2026-12-24T10:00:00Z', { verifiedInTransit: true, now: new Date('2026-12-24T12:00:00Z') });
  assert.equal(r.allowed, false);
  assert.equal(r.reason, 'goods-verified-in-transit');
});

ok('Telangana PT slabs: ₹14k -> 0, ₹18k -> 150, ₹30k -> 200', () => {
  assert.equal(calculateProfessionalTax(14000, { state: 'Telangana' }), 0);
  assert.equal(calculateProfessionalTax(18000, { state: 'Telangana' }), 150);
  assert.equal(calculateProfessionalTax(30000, { state: 'Telangana' }), 200);
});

ok('Maharashtra PT Feb ₹300 & female ≤ ₹25k exemption', () => {
  assert.equal(calculateProfessionalTax(30000, { state: 'Maharashtra', month: 2 }), 300);
  assert.equal(calculateProfessionalTax(24000, { state: 'Maharashtra', gender: 'F' }), 0);
});

ok('Gratuity eligibility & 15/26 formula (capped at ₹20L)', () => {
  assert.equal(calculateGratuity(30000, 4.9).eligible, false);
  const g = calculateGratuity(26000, 5.6);
  assert.equal(g.eligible, true);
  assert.equal(g.completedYears, 6);
  assert.equal(g.amount, 90000);
  assert.equal(calculateGratuity(500000, 15).amount, 2000000);
});

ok('Full & Final settlement totals accurately', () => {
  const f = calculateFullAndFinal({
    monthlyGross: 30000,
    lastBasicPlusDa: 26000,
    daysInExitMonth: 30,
    workedDays: 15,
    leaveBalanceDays: 5,
    yearsOfService: 5,
    noticeShortfallDays: 5,
    advancesDue: 2000,
  });
  assert.equal(f.proratedSalary, 15000);
  assert.equal(f.leaveEncashment, 5000);
  assert.equal(f.gratuity, 75000);
  assert.equal(f.totalEarnings, 95000);
  assert.equal(f.totalDeductions, 7000);
  assert.equal(f.netPayable, 88000);
});

ok('3-way match passes when PO, GRN & Bill align', () => {
  const res = matchPoGrnBill(
    { items: [{ name: 'Solar Cable', qty: 10, rate: 100, amount: 1000 }] },
    { items: [{ name: 'Solar Cable', qty: 10, rate: 100, amount: 1000 }] },
    { items: [{ name: 'Solar Cable', qty: 10, rate: 100, amount: 1000 }] }
  );
  assert.equal(res.matched, true);
  assert.equal(res.status, 'matched');
});

ok('3-way match catches qty > GRN & rate mismatch', () => {
  const res = matchPoGrnBill(
    { items: [{ name: 'Solar Cable', qty: 10, rate: 100, amount: 1000 }] },
    { items: [{ name: 'Solar Cable', qty: 8, rate: 100, amount: 800 }] },
    { items: [{ name: 'Solar Cable', qty: 10, rate: 120, amount: 1200 }] }
  );
  assert.equal(res.matched, false);
  assert.ok(res.issues.some((i) => i.code === 'qty_mismatch'));
  assert.ok(res.issues.some((i) => i.code === 'rate_mismatch'));
});

ok('Cash-flow forecast projects 30/60/90 horizons and flags shortfall', () => {
  const cf = buildCashFlowForecast({
    openingBalance: 50000,
    today: new Date('2026-12-01T12:00:00Z'),
    bills: [{ id: '1', invoiceType: 'tax-invoice', status: 'unpaid', totalAmount: 40000, dueDate: '2026-12-20' }],
    purchaseBills: [{ id: 'p1', status: 'unpaid', totalAmount: 120000, dueDate: '2026-12-15' }],
  });
  assert.equal(cf.horizons[0].inflows, 40000);
  assert.equal(cf.horizons[0].outflows, 120000);
  assert.equal(cf.horizons[0].projectedClosing, -30000);
  assert.equal(cf.hasLiquidityRisk, true);
});

console.log(`p0-p2-test: ${passed} passed, 0 failed`);
