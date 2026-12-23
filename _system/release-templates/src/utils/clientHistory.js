// Smart Client/Vendor History Auto-Fill (suggests last billed Rate, Unit, HSN/SAC & GST%).

const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Find the most recent line item billed to the given client matching itemName/description.
 * Works purely locally over already-loaded bills — zero extra API requests.
 */
export function findLastClientItemRate(bills = [], clientName = '', itemQuery = '') {
  const cKey = norm(clientName);
  const qKey = norm(itemQuery);
  if (!cKey || qKey.length < 2) return null;

  const sorted = [...(bills || [])].sort((a, b) =>
    String(b.invoiceDate || b.createdAt || '').localeCompare(String(a.invoiceDate || a.createdAt || ''))
  );

  for (const b of sorted) {
    if (String(b.status || '').toLowerCase() === 'cancelled') continue;
    const bClient = norm(b.clientName || b.data?.client?.name || '');
    if (bClient !== cKey) continue;
    const items = Array.isArray(b.data?.items) ? b.data.items : [];
    for (const it of items) {
      const iName = norm(it.name || '');
      const iDesc = norm(it.description || '');
      if ((iName && (iName === qKey || iName.includes(qKey) || qKey.includes(iName)))
        || (iDesc && (iDesc === qKey || iDesc.includes(qKey)))) {
        return {
          rate: Number(it.rate) || 0,
          unit: it.unit || '',
          hsn: it.hsn || it.sac || '',
          taxPercent: it.taxPercent ?? it.gstRate ?? '',
          date: String(b.invoiceDate || '').slice(0, 10),
          docNo: b.invoiceNumber || b.id,
        };
      }
    }
  }
  return null;
}

/**
 * Find the most recent line item ordered from the given vendor in past Purchase Orders.
 */
export function findLastVendorPoItemRate(purchaseOrders = [], vendorName = '', itemQuery = '') {
  const vKey = norm(vendorName);
  const qKey = norm(itemQuery);
  if (!vKey || qKey.length < 2) return null;

  const sorted = [...(purchaseOrders || [])].sort((a, b) =>
    String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || ''))
  );

  for (const po of sorted) {
    const pVendor = norm(po.vendorName || po.supplierName || '');
    if (pVendor !== vKey) continue;
    const items = Array.isArray(po.items) ? po.items : [];
    for (const it of items) {
      const iName = norm(it.description || it.name || '');
      if (iName && (iName === qKey || iName.includes(qKey) || qKey.includes(iName))) {
        return {
          rate: Number(it.rate) || 0,
          unit: it.unit || '',
          hsn: it.hsn || '',
          taxPercent: it.taxPercent ?? it.gstRate ?? '',
          date: String(po.date || '').slice(0, 10),
          docNo: po.poNumber || po.id,
        };
      }
    }
  }
  return null;
}
