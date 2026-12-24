/**
 * Offline e-invoice JSON builder (schema-oriented, no fake IRN).
 * Production IRN requires GSP + static IP — see EinvoiceSettingsPanel.
 */

function onlyDigits(s) {
  return String(s || '').replace(/\D/g, '');
}

export function validateEinvoiceBill(bill, profile) {
  const errors = [];
  const p = profile || {};
  const gstin = String(p.gstin || bill?.sellerGstin || '').toUpperCase();
  if (!gstin) {
    errors.push('Business GSTIN missing (Settings → Business details)');
  } else if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
    errors.push('Business GSTIN invalid (Settings → Business details)');
  }
  const bizName = String(p.businessName || p.name || '').trim();
  if (!bizName || bizName.length < 3) {
    errors.push('Business name missing or shorter than 3 letters (Settings → Business details)');
  }
  if (!String(p.address || '').trim() || !String(p.city || '').trim() || !onlyDigits(p.pincode || p.pin).slice(0, 6) || !String(p.state || '').trim()) {
    errors.push('Business address, city, PIN code, or state missing (Settings → Business details)');
  }
  const client = bill?.data?.client || bill?.client || {};
  const buyerPin = onlyDigits(client.pincode || client.pin || bill?.clientPin || '');
  if (!buyerPin || buyerPin.length !== 6) {
    errors.push("Client's PIN code missing");
  }
  const buyer = client.gstin || bill?.clientGstin || '';
  const items = bill?.data?.items || bill?.items || [];
  if (!items.length) errors.push('No line items');
  items.forEach((it, i) => {
    const hsn = onlyDigits(it.hsn || it.sac || '');
    if (buyer && hsn && ![4, 6, 8].includes(hsn.length)) {
      errors.push(`Line ${i + 1}: HSN/SAC must be 4, 6 or 8 digits for B2B`);
    }
  });
  const total = Number(bill?.totalAmount ?? bill?.data?.totals?.total ?? 0) || 0;
  if (total <= 0) errors.push('Grand total must be positive');
  return { ok: errors.length === 0, errors };
}

export function buildEinvoiceJson(bill, profile) {
  const v = validateEinvoiceBill(bill, profile);
  const items = bill?.data?.items || bill?.items || [];
  const client = bill?.data?.client || {};
  const doc = {
    Version: '1.1',
    TranDtls: { TaxSch: 'GST', SupTyp: 'B2B', RegRev: 'N', EcmGstin: null, IgstOnIntra: 'N' },
    DocDtls: {
      Typ: /credit/i.test(String(bill.invoiceType || '')) ? 'CRN' : 'INV',
      No: bill.invoiceNumber || bill.id,
      Dt: (bill.invoiceDate || '').slice(0, 10).split('-').reverse().join('/'),
    },
    SellerDtls: {
      Gstin: profile?.gstin || '',
      LglNm: profile?.businessName || profile?.name || '',
      Addr1: profile?.address || '',
      Loc: profile?.city || profile?.state || '',
      Pin: Number(onlyDigits(profile?.pincode || profile?.pin).slice(0, 6)) || 0,
      Stcd: onlyDigits(profile?.gstin).slice(0, 2) || '',
    },
    BuyerDtls: {
      Gstin: client.gstin || bill.clientGstin || '',
      LglNm: client.name || bill.clientName || '',
      Pos: (client.gstin || '').slice(0, 2) || '',
      Addr1: client.address || '',
      Loc: client.city || client.state || '',
      Pin: Number(onlyDigits(client.pincode || client.pin).slice(0, 6)) || 0,
      Stcd: (client.gstin || '').slice(0, 2) || '',
    },
    ItemList: items.map((it, i) => ({
      SlNo: String(i + 1),
      PrdDesc: it.name || it.description || '',
      HsnCd: onlyDigits(it.hsn || it.sac || ''),
      Qty: Number(it.quantity ?? it.qty) || 0,
      Unit: it.unit || 'NOS',
      UnitPrice: Number(it.rate) || 0,
      TotAmt: Number(it.amount) || (Number(it.quantity || it.qty || 0) * Number(it.rate || 0)),
      GstRt: Number(it.taxPercent || it.taxRate) || 0,
    })),
    ValDtls: {
      AssVal: Number(bill?.data?.totals?.taxable) || 0,
      CgstVal: Number(bill?.data?.totals?.cgst) || 0,
      SgstVal: Number(bill?.data?.totals?.sgst) || 0,
      IgstVal: Number(bill?.data?.totals?.igst) || 0,
      CesVal: 0,
      TotInvVal: Number(bill.totalAmount) || 0,
    },
    _sdMeta: {
      validated: v.ok,
      validationErrors: v.errors,
      note: 'Offline payload only — IRN requires configured GSP. Do not treat as filed.',
    },
  };
  return { json: doc, validation: v };
}

/**
 * Statutory GST Rule: an e-Invoice IRN can ONLY be cancelled on the IRP
 * within 24 hours of its AckDt (acknowledgement timestamp). After 24 hours,
 * cancel is blocked — issue a Credit Note instead.
 */
export function checkIrnCancellationWindow(ackDt, now = new Date()) {
  if (!ackDt) return { allowed: false, reason: 'missing-ack-dt', hoursElapsed: null };
  const ack = ackDt instanceof Date ? ackDt : new Date(ackDt);
  const ref = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(ack.getTime()) || Number.isNaN(ref.getTime())) {
    return { allowed: false, reason: 'invalid-ack-dt', hoursElapsed: null };
  }
  const hoursElapsed = (ref.getTime() - ack.getTime()) / 3600000;
  if (hoursElapsed < 0) {
    return { allowed: false, reason: 'future-ack-dt', hoursElapsed: Math.round(hoursElapsed * 100) / 100 };
  }
  const remaining = Math.max(0, 24 - hoursElapsed);
  return {
    allowed: hoursElapsed <= 24,
    hoursElapsed: Math.round(hoursElapsed * 100) / 100,
    hoursRemaining: Math.round(remaining * 100) / 100,
    reason: hoursElapsed <= 24 ? 'within-24h-window' : 'window-expired-issue-credit-note',
  };
}

/**
 * e-Way Bill cancellation window: within 24 hours of generation time,
 * provided goods have not been verified in transit.
 */
export function checkEwbCancellationWindow(ewbDate, { verifiedInTransit = false, now = new Date() } = {}) {
  if (verifiedInTransit) {
    return { allowed: false, reason: 'goods-verified-in-transit', hoursElapsed: null };
  }
  const res = checkIrnCancellationWindow(ewbDate, now);
  return {
    ...res,
    reason: res.allowed ? 'within-24h-window' : (res.reason === 'window-expired-issue-credit-note' ? 'ewb-cancel-window-expired' : res.reason),
  };
}
