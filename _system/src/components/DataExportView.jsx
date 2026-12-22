import { useState } from 'react';
import { Download, FileSpreadsheet, FileText, ExternalLink, Upload } from 'lucide-react';
import { buildTallySalesXml, buildTallyPurchaseXml } from '../utils/tallyXml';
import { buildBusySalesRegisterCsv, buildBusyPurchaseRegisterCsv } from '../utils/registerExport';
import { toast } from './Toast';
import { getAllBills, getAllPurchases, getProfile, saveBill, savePurchase } from '../store';
import {
  salesTemplateCsv, purchaseTemplateCsv, billsToSalesCsv, purchasesToCsv,
  salesCsvToBills, purchaseCsvToRecords,
} from '../utils/bulkCsv';
import { belongsToProfile } from '../utils';


function downloadText(filename, text, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    try { a.remove(); } catch (_) {}
    URL.revokeObjectURL(url);
  }, 1500);
}

function csvEscape(v) {
  const s = v == null ? '' : String(v);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function Card({ title, desc, onClick, busy, icon: Icon }) {
  return (
    <div className="glass-panel" style={{ padding: '1.1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: 10, minHeight: 140 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {Icon ? <Icon size={18} style={{ color: 'var(--primary, #4f46e5)' }} /> : null}
        <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600 }}>{title}</h3>
      </div>
      <p style={{ margin: 0, flex: 1, fontSize: '0.8rem', color: 'var(--text-muted, #64748b)', lineHeight: 1.45 }}>{desc}</p>
      <button type="button" className="btn btn-primary btn-sm" disabled={!!busy} onClick={onClick} style={{ alignSelf: 'flex-start' }}>
        <Download size={14} /> {busy ? 'Working…' : 'Download / Open'}
      </button>
    </div>
  );
}

export default function DataExportView({ embedded = false } = {}) {
  const [busy, setBusy] = useState('');

  const run = async (key, fn) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      console.error(e);
      toast(e?.message || 'Export failed', 'error');
    } finally {
      setBusy('');
    }
  };

  const exportSalesCsv = async () => {
    const bills = await getAllBills();
    const rows = [['Invoice Number', 'Date', 'Type', 'Client', 'Status', 'Total', 'Paid', 'Tax']];
    for (const b of bills || []) {
      rows.push([
        b.invoiceNumber || b.id,
        b.data?.details?.invoiceDate || b.invoiceDate || '',
        b.invoiceType || '',
        b.clientName || b.data?.client?.name || '',
        b.status || '',
        b.totalAmount ?? '',
        b.paidAmount ?? '',
        b.totalTaxAmount ?? '',
      ].map(csvEscape));
    }
    downloadText('sales-export.csv', rows.map(r => r.join(',')).join('\n'));
    toast(`Sales CSV: ${Math.max(0, rows.length - 1)} rows`, 'success');
  };

  const exportPurchasesCsv = async () => {
    const list = await getAllPurchases();
    const rows = [['Bill No', 'Date', 'Vendor', 'Status', 'Total', 'GSTIN']];
    for (const p of list || []) {
      rows.push([
        p.billNumber || p.invoiceNumber || p.id,
        p.date || p.billDate || '',
        p.vendorName || p.supplierName || '',
        p.status || '',
        p.totalAmount ?? p.grandTotal ?? '',
        p.vendorGstin || p.gstin || '',
      ].map(csvEscape));
    }
    downloadText('purchases-export.csv', rows.map(r => r.join(',')).join('\n'));
    toast(`Purchases CSV: ${Math.max(0, rows.length - 1)} rows`, 'success');
  };

  const openGst = (hint) => {
    try {
      sessionStorage.setItem('sd_gstr_export_hint', hint || '');
      sessionStorage.setItem('gst_currentView', 'filing');
      window.dispatchEvent(new CustomEvent('sd-navigate', { detail: 'filing' }));
    } catch (_) {}
    toast(`GST Returns opened — use ${hint || 'export'} there (same engine)`, 'info');
  };

  return (
    <div className="glass-panel" style={{ padding: '1.25rem' }}>
      {!embedded && (
        <div style={{ marginBottom: '1rem' }}>
          <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.15rem' }}>Data export</h2>
          <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted, #64748b)' }}>
            One place for common downloads. GSTR-1 / GSTR-3B / HSN use the same GST Returns engine (no duplicate formulas).
          </p>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '0.9rem' }}>
        <Card
          title="GSTR-1"
          desc="B2B / B2C / HSN for the selected period. Opens GST Returns."
          icon={FileText}
          busy={busy === 'g1'}
          onClick={() => run('g1', () => openGst('GSTR-1'))}
        />
        <Card
          title="GSTR-3B"
          desc="Summary return JSON / tables. Opens GST Returns."
          icon={FileText}
          busy={busy === 'g3'}
          onClick={() => run('g3', () => openGst('GSTR-3B'))}
        />
        <Card
          title="HSN summary"
          desc="HSN/SAC taxable and tax totals. Opens GST Returns."
          icon={FileSpreadsheet}
          busy={busy === 'hsn'}
          onClick={() => run('hsn', () => openGst('HSN'))}
        />
        <Card
          title="Sales CSV"
          desc="All invoices (number, date, type, client, totals) for Excel."
          icon={Download}
          busy={busy === 'sales'}
          onClick={() => run('sales', exportSalesCsv)}
        />
        <Card
          title="Purchases CSV"
          desc="Purchase bills list for Excel."
          icon={Download}
          busy={busy === 'purch'}
          onClick={() => run('purch', exportPurchasesCsv)}
        />
        <Card
          title="Tally XML — Sales"
          desc="Basic Sales vouchers XML for CA import into Tally (tax invoices; excludes QUO/PI/DC)."
          icon={FileText}
          busy={busy === 'txmls'}
          onClick={() => run('txmls', async () => {
            const bills = await getAllBills();
            let company = 'SD Dynamics';
            try { const p = await getProfile(); company = p?.businessName || p?.name || company; } catch (_) {}
            downloadText('tally-sales.xml', buildTallySalesXml(bills, company), 'application/xml');
            toast('Tally sales XML downloaded', 'success');
          })}
        />
        <Card
          title="Tally XML — Purchases"
          desc="Basic Purchase vouchers XML for Tally."
          icon={FileText}
          busy={busy === 'txmlp'}
          onClick={() => run('txmlp', async () => {
            const purchases = await getAllPurchases();
            let company = 'SD Dynamics';
            try { const p = await getProfile(); company = p?.businessName || p?.name || company; } catch (_) {}
            downloadText('tally-purchases.xml', buildTallyPurchaseXml(purchases, company), 'application/xml');
            toast('Tally purchase XML downloaded', 'success');
          })}
        />
        <Card
          title="Sales register (Busy/Zoho-style)"
          desc="Date, party, GSTIN, voucher, taxable, CGST/SGST/IGST, total, place of supply."
          icon={Download}
          busy={busy === 'bsales'}
          onClick={() => run('bsales', async () => {
            const bills = await getAllBills();
            downloadText('sales-register-busy.csv', buildBusySalesRegisterCsv(bills), 'text/csv;charset=utf-8');
            toast('Sales register CSV downloaded', 'success');
          })}
        />
        <Card
          title="Purchase register (Busy/Zoho-style)"
          desc="Supplier register for Excel / CA worksheets."
          icon={Download}
          busy={busy === 'bpurch'}
          onClick={() => run('bpurch', async () => {
            const purchases = await getAllPurchases();
            downloadText('purchase-register-busy.csv', buildBusyPurchaseRegisterCsv(purchases), 'text/csv;charset=utf-8');
            toast('Purchase register CSV downloaded', 'success');
          })}
        />
      </div>

      <h3 style={{ margin: '1.5rem 0 0.5rem', fontSize: '0.95rem' }}>Bulk CSV (line items)</h3>
      <p style={{ margin: '0 0 0.75rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
        One row per line item. Same invoice/bill number groups into one document. Export → edit in Excel → import. Existing numbers are skipped.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '0.75rem' }}>
        <Card
          title="Sales CSV template"
          desc="Download empty template with sample row."
          icon={Download}
          busy={busy === 'stpl'}
          onClick={() => run('stpl', async () => {
            downloadText('sales-import-template.csv', salesTemplateCsv());
            toast('Sales template downloaded', 'success');
          })}
        />
        <Card
          title="Export sales (line CSV)"
          desc="All sales invoices as one-row-per-item CSV (this company)."
          icon={FileSpreadsheet}
          busy={busy === 'sline'}
          onClick={() => run('sline', async () => {
            const [list, prof] = await Promise.all([getAllBills(), getProfile()]);
            const mine = (list || []).filter(b => belongsToProfile(b, prof));
            downloadText('sales-lines-export.csv', billsToSalesCsv(mine));
            toast(`Sales lines: ${mine.length} invoices`, 'success');
          })}
        />
        <Card
          title="Import sales CSV"
          desc="Choose a CSV file. Existing invoice numbers are not overwritten."
          icon={Upload}
          busy={busy === 'simp'}
          onClick={() => run('simp', async () => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.csv,text/csv';
            const file = await new Promise((resolve) => {
              input.onchange = () => resolve(input.files?.[0] || null);
              input.click();
            });
            if (!file) return;
            const text = await file.text();
            const prof = await getProfile().catch(() => ({}));
            const existing = await getAllBills();
            const ids = new Set((existing || []).flatMap(b => [b.id, b.invoiceNumber].filter(Boolean).map(String)));
            const { bills, warnings, count } = salesCsvToBills(text, { profile: prof || {}, existingIds: ids });
            let saved = 0;
            for (const bill of bills) {
              try {
                await saveBill(bill);
                saved++;
              } catch (e) {
                warnings.push(`${bill.invoiceNumber}: ${e.message || 'save failed'}`);
              }
            }
            toast(`Imported ${saved}/${count} sales invoices` + (warnings.length ? ` (${warnings.length} notes)` : ''), saved ? 'success' : 'warning');
            if (warnings.length) console.warn('[sales CSV import]', warnings);
          })}
        />
        <Card
          title="Purchase CSV template"
          desc="Download empty purchase template."
          icon={Download}
          busy={busy === 'ptpl'}
          onClick={() => run('ptpl', async () => {
            downloadText('purchase-import-template.csv', purchaseTemplateCsv());
            toast('Purchase template downloaded', 'success');
          })}
        />
        <Card
          title="Export purchases (line CSV)"
          desc="Purchase bills as one-row-per-item (this company)."
          icon={FileSpreadsheet}
          busy={busy === 'pline'}
          onClick={() => run('pline', async () => {
            const [list, prof] = await Promise.all([getAllPurchases(), getProfile()]);
            const mine = (list || []).filter(p => belongsToProfile(p, prof));
            downloadText('purchase-lines-export.csv', purchasesToCsv(mine));
            toast(`Purchase lines: ${mine.length} bills`, 'success');
          })}
        />
        <Card
          title="Import purchase CSV"
          desc="Choose a CSV file. Existing bill numbers are skipped."
          icon={Upload}
          busy={busy === 'pimp'}
          onClick={() => run('pimp', async () => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.csv,text/csv';
            const file = await new Promise((resolve) => {
              input.onchange = () => resolve(input.files?.[0] || null);
              input.click();
            });
            if (!file) return;
            const text = await file.text();
            const [prof, existing] = await Promise.all([getProfile().catch(() => ({})), getAllPurchases()]);
            const { purchases, warnings, count } = purchaseCsvToRecords(text, { profile: prof || {}, existing: existing || [] });
            let saved = 0;
            for (const row of purchases) {
              try {
                await savePurchase(row);
                saved++;
              } catch (e) {
                warnings.push(`${row.billNo}: ${e.message || 'save failed'}`);
              }
            }
            toast(`Imported ${saved}/${count} purchase bills` + (warnings.length ? ` (${warnings.length} notes)` : ''), saved ? 'success' : 'warning');
            if (warnings.length) console.warn('[purchase CSV import]', warnings);
          })}
        />
      </div>
      <p style={{ margin: '1rem 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
        <ExternalLink size={12} style={{ verticalAlign: 'middle' }} /> Tip: For full GSTR JSON with period filters, always finish export inside <strong>Compliance → GST Returns</strong>. Existing simple Sales/Purchases CSV and Tally/Busy exports above are unchanged.
      </p>
    </div>
  );
}
