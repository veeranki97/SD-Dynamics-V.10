/**
 * Indian HRMS Statutory Compliance Utilities (pure, zero dependencies).
 * - State-wise Professional Tax (PT) slabs (TG, AP, MH, KA, TN, GJ, WB)
 * - Full-and-Final (F&F) Settlement calculator incl. Payment of Gratuity Act (15/26 × yrs)
 */

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const STATE_PT_SLABS = {
  telangana: [
    { max: 15000, tax: 0 },
    { max: 20000, tax: 150 },
    { max: Infinity, tax: 200 },
  ],
  'andhra pradesh': [
    { max: 15000, tax: 0 },
    { max: 20000, tax: 150 },
    { max: Infinity, tax: 200 },
  ],
  maharashtra: [
    { max: 7500, tax: 0 },
    { max: 10000, tax: 175 },
    { max: Infinity, tax: 200 },
  ],
  karnataka: [
    { max: 24999, tax: 0 },
    { max: Infinity, tax: 200 },
  ],
  gujarat: [
    { max: 11999, tax: 0 },
    { max: Infinity, tax: 200 },
  ],
  'west bengal': [
    { max: 10000, tax: 0 },
    { max: 15000, tax: 110 },
    { max: 25000, tax: 130 },
    { max: 40000, tax: 150 },
    { max: Infinity, tax: 200 },
  ],
};

/**
 * Compute monthly Professional Tax (PT) in INR.
 * @param {number} grossMonthly
 * @param {{ state?: string, month?: number, gender?: string }} opts
 */
export function calculateProfessionalTax(grossMonthly, opts = {}) {
  const gross = Math.max(0, Number(grossMonthly) || 0);
  const state = String(opts.state || 'telangana').trim().toLowerCase();
  const month = Number(opts.month) || 0;
  const gender = String(opts.gender || '').trim().toLowerCase();

  // Maharashtra exempts female employees earning up to ₹25,000 and charges ₹300 in February
  if (state === 'maharashtra') {
    if ((gender === 'f' || gender === 'female') && gross <= 25000) return 0;
    if (gross > 10000 && month === 2) return 300;
  }

  // Tamil Nadu PT is billed half-yearly (slab shown as monthly equivalent)
  if (state === 'tamil nadu') {
    if (gross <= 3500) return 0;
    if (gross <= 5000) return 22.5;
    if (gross <= 7500) return 52.5;
    if (gross <= 10000) return 115;
    if (gross <= 12500) return 171;
    return 208.33;
  }

  const slabs = STATE_PT_SLABS[state];
  if (!slabs) return 0;
  for (const s of slabs) {
    if (gross <= s.max) return s.tax;
  }
  return 0;
}

/**
 * Payment of Gratuity Act, 1972: eligible after 5 continuous years (4y 240d rule optional).
 * Formula: (15 / 26) × last drawn (Basic + DA) × completed years (capped at ₹20,00,000).
 */
export function calculateGratuity(lastBasicPlusDa, yearsOfService, { cap = 2000000 } = {}) {
  const base = Math.max(0, Number(lastBasicPlusDa) || 0);
  const yrsRaw = Math.max(0, Number(yearsOfService) || 0);
  if (yrsRaw < 5) return { eligible: false, completedYears: Math.floor(yrsRaw), amount: 0 };
  const whole = Math.floor(yrsRaw);
  const frac = yrsRaw - whole;
  // > 6 months rounds up to next completed year under the Act
  const completedYears = frac > 0.5 ? whole + 1 : whole;
  const raw = (15 / 26) * base * completedYears;
  return {
    eligible: true,
    completedYears,
    amount: Math.min(cap, Math.round(raw)),
  };
}

/**
 * Full-and-Final (F&F) Settlement calculation.
 */
export function calculateFullAndFinal({
  monthlyGross = 0,
  lastBasicPlusDa = 0,
  daysInExitMonth = 30,
  workedDays = 0,
  leaveBalanceDays = 0,
  yearsOfService = 0,
  noticeShortfallDays = 0,
  advancesDue = 0,
  otherRecoveries = 0,
  tdsDeduction = 0,
  bonusOrIncentive = 0,
} = {}) {
  const denom = Math.max(1, Number(daysInExitMonth) || 30);
  const proratedSalary = round2((Math.max(0, Number(monthlyGross) || 0) / denom) * Math.max(0, Number(workedDays) || 0));
  const dailyBasicDa = Math.max(0, Number(lastBasicPlusDa) || 0) / 26;
  const leaveEncashment = round2(dailyBasicDa * Math.max(0, Number(leaveBalanceDays) || 0));
  const gratuity = calculateGratuity(lastBasicPlusDa, yearsOfService);
  const bonus = round2(Math.max(0, Number(bonusOrIncentive) || 0));
  const noticeRecovery = round2((Math.max(0, Number(monthlyGross) || 0) / denom) * Math.max(0, Number(noticeShortfallDays) || 0));
  const totalEarnings = round2(proratedSalary + leaveEncashment + gratuity.amount + bonus);
  const totalDeductions = round2(
    noticeRecovery +
    Math.max(0, Number(advancesDue) || 0) +
    Math.max(0, Number(otherRecoveries) || 0) +
    Math.max(0, Number(tdsDeduction) || 0)
  );
  return {
    proratedSalary,
    leaveEncashment,
    gratuity: gratuity.amount,
    gratuityEligible: gratuity.eligible,
    bonus,
    totalEarnings,
    noticeRecovery,
    advancesDue: round2(advancesDue),
    otherRecoveries: round2(otherRecoveries),
    tdsDeduction: round2(tdsDeduction),
    totalDeductions,
    netPayable: round2(totalEarnings - totalDeductions),
  };
}
