import { resolveWoCostCenter, resolveWoSite } from '../utils/workOrder';
import { useState, useEffect, useRef } from 'react';
import { Receipt, Plus, Trash2, Search, Printer, Pencil, Layers, X } from 'lucide-react';
import { getAllReceipts, saveReceipt, reverseReceipt, deleteReceipt, getAllBills, getProfile, getNextInvoiceNumber, saveBill, saveJournal, getAllWorkOrders, getAllCostCenters, getAllClients } from '../store';
import { journalFromPayment } from '../utils/ledger';
import { saveJournalIfLegacy } from '../utils/glClient';
import { formatCurrency, numberToWords, belongsToProfile, isUnassignedToBusiness } from '../utils';
import { isCancelled, isConverted } from '../utils/revenueFilter';
import { planBulkAllocation } from '../utils/bulkPayment';
import UnassignedBanner from './UnassignedBanner';
import { toast } from './Toast';
import { getPrintSettings, drawUniversalDocHeader, drawUniversalSignatureBox, drawUniversalDocFooter } from '../utils/printSettings';
import { confirmAction } from './ConfirmModal';
import { useUnsavedGuard } from './UnsavedGuardModal';
import PageHeader from './PageHeader';

const PAYMENT_MODES = ['Bank Transfer', 'UPI', 'Cash', 'Cheque', 'Card', 'Other'];

const emptyForm = {
  date: new Date().toISOString().split('T')[0],
  receiptNo: '',
  clientName: '',
  clientAddress: '',
  amount: '',
  paymentMode: 'Bank Transfer',
  referenceNo: '',
  againstInvoice: '',
  note: '',
  paymentType: 'invoice', // advance | invoice | vendor
  direction: 'in', // in | out
  site: '',
  workOrderId: '',
  workOrderNo: '',
  costCenterId: '',
};

export default function ReceiptVoucher() {
  const [receipts, setReceipts] = useState([]);
  const [bills, setBills] = useState([]);
  const [profile, setProfile] = useState({});
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [workOrders, setWorkOrders] = useState([]);
  const [vendorsList, setVendorsList] = useState([]);
  const [clientsList, setClientsList] = useState([]);
  const [costCenters, setCostCenters] = useState([]);
  const [form, setForm] = useState({ ...emptyForm });
  const [previewReceipt, setPreviewReceipt] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const receiptRef = useRef(null);
  
  // Bulk FIFO allocation
  const [showBulk, setShowBulk] = useState(false);
  const [bulkClient, setBulkClient] = useState('');
  const [bulkAmount, setBulkAmount] = useState('');
  const [bulkMode, setBulkMode] = useState('Bank Transfer');
  const [bulkPreview, setBulkPreview] = useState(null);
  const [bulkSaving, setBulkSaving] = useState(false);

  const loadData = async () => {
    try {
      const [recs, bls, prof] = await Promise.all([getAllReceipts(), getAllBills(), getProfile()]);
      setReceipts((recs || []).filter(r => belongsToProfile(r, prof)));
      setBills((bls || []).filter(b => belongsToProfile(b, prof)));
      setProfile(prof || {});
    } catch {
      toast('Failed to load data', 'error');
    }
  };

  useEffect(() => {
    getAllWorkOrders().then(setWorkOrders).catch(() => {});
    getAllClients().then(all => {
      const list = all || [];
      setVendorsList(list.filter(c => c.isVendor || c.type === 'vendor'));
      setClientsList(list.filter(c => !c.isVendor && c.type !== 'vendor'));
    }).catch(() => {});
    getAllCostCenters().then(setCostCenters).catch(() => {});
  }, []);
  
  useEffect(() => {
    loadData();
  }, []);

  const getNextReceiptNo = async () => {
    try {
      const raw = await getNextInvoiceNumber('REC', { peek: true, explicitPrefix: true });
      return String(raw || '').trim() || 'REC-001';
    } catch {
      return 'REC-001';
    }
  };

  const filtered = search.trim()
    ? receipts.filter(r => {
        const q = search.toLowerCase();
        return (
          (r.clientName || '').toLowerCase().includes(q) ||
          (r.receiptNo || '').toLowerCase().includes(q) ||
          (r.referenceNo || '').toLowerCase().includes(q) ||
          (r.againstInvoice || '').toLowerCase().includes(q) ||
          (r.note || '').toLowerCase().includes(q)
        );
      })
    : receipts;

  const openAdd = async () => {
    const receiptNo = await getNextReceiptNo();
    setForm({ ...emptyForm, receiptNo });
    setEditingId(null);
    setShowForm(true);
  };

  const openEdit = (rcp) => {
    setForm({
      date: rcp.date || new Date().toISOString().split('T')[0],
      receiptNo: rcp.receiptNo || '',
      clientName: rcp.clientName || '',
      clientAddress: rcp.clientAddress || '',
      amount: String(Math.abs(rcp.amount ?? '')),
      paymentMode: rcp.paymentMode || 'Bank Transfer',
      referenceNo: rcp.referenceNo || '',
      againstInvoice: rcp.againstInvoice || '',
      note: rcp.note || '',
      paymentType: rcp.paymentType || 'invoice',
      direction: rcp.direction || (Number(rcp.amount) < 0 ? 'out' : 'in'),
      site: rcp.site || '',
      workOrderId: rcp.workOrderId || '',
      workOrderNo: rcp.workOrderNo || '',
      costCenterId: rcp.costCenterId || '',
    });
    setEditingId(rcp.id);
    setShowForm(true);
  };

  const doCloseForm = () => { setShowForm(false); setForm({ ...emptyForm }); setEditingId(null); };

  const updateField = (field, value) => setForm(prev => ({ ...prev, [field]: value }));

  const handleTypeChange = (type) => {
    const direction = type === 'vendor' ? 'out' : 'in';
    updateField('paymentType', type);
    updateField('direction', direction);
    
    // Clear irrelevant fields when switching types
    if (type === 'invoice') {
      updateField('site', '');
      updateField('workOrderId', '');
      updateField('costCenterId', '');
    } else if (type === 'advance') {
      updateField('againstInvoice', '');
    }

    if (!editingId) {
      getNextInvoiceNumber('PAY', { peek: true, explicitPrefix: true }).then(raw => {
        const n = String(raw || '');
        const digits = (n.match(/(\d+)\s*$/) || [])[1];
        updateField('receiptNo', digits ? 'PAY-' + String(Number(digits)).padStart(3, '0') : (n.startsWith('PAY') ? n : 'PAY-' + (n || '001')));
      }).catch(() => {});
    }
  };

  const selectInvoice = (bill) => {
    setForm(prev => ({
      ...prev,
      paymentType: 'invoice',
      direction: 'in',
      clientName: bill.clientName || '',
      clientAddress: bill.data?.client?.address || '',
      amount: String(Math.max(0, bill.totalAmount - (bill.paidAmount || 0))),
      againstInvoice: bill.invoiceNumber || '',
    }));
  };

  const handleSave = async () => {
    if (!form.clientName.trim()) { toast('Party name required', 'warning'); return false; }
    if (!form.amount || parseFloat(form.amount) <= 0) { toast('Enter valid amount', 'warning'); return false; }
    try {
      const existing = editingId ? receipts.find(r => r.id === editingId) : null;
      const receiptId = editingId || ('rcp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
      const receipt = {
        ...form,
        id: receiptId,
        // Let server issue canonical REC/FY/### when adding new receipt unless user typed a custom non-PAY preview number
        receiptNo: editingId ? form.receiptNo : (form.receiptNo && !/^PAY-\d+$/i.test(form.receiptNo) ? form.receiptNo : undefined),
        amount: (form.direction === 'out' ? -1 : 1) * Math.abs(parseFloat(form.amount) || 0),
        paymentType: form.paymentType || 'invoice',
        direction: form.direction || 'in',
        ownerGstin: existing ? (existing.ownerGstin || '') : (profile?.gstin || ''),
        ownerName: existing ? (existing.ownerName || '') : (profile?.businessName || ''),
      };
      const savedReceipt = await saveReceipt(receipt);
      const receiptNo = savedReceipt?.receiptNumber || savedReceipt?.receiptNo || form.receiptNo || receiptId;

      const modeMap = { 'Bank Transfer': 'bank-transfer', 'UPI': 'upi', 'Cash': 'cash', 'Cheque': 'cheque', 'Card': 'card', 'Other': 'other' };
      const paidAmount = parseFloat(form.amount);
      const stripReceiptFromBill = async (bill) => {
        if (!bill) return;
        const priorPayments = bill.payments || [];
        const kept = priorPayments.filter(p => p.id !== receiptId && p.receiptNo !== receiptNo);
        if (kept.length === priorPayments.length) return;
        const newTotal = kept.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const nextStatus = newTotal >= (Number(bill.totalAmount) || 0) ? 'paid' : (newTotal > 0 ? 'partial' : 'unpaid');
        await saveBill({ ...bill, paidAmount: newTotal, status: nextStatus, payments: kept }, { overwrite: true });
      };

      if (editingId) {
        try {
          const original = receipts.find(r => r.id === editingId);
          const oldRef = original?.againstInvoice?.trim();
          const newRef = form.againstInvoice?.trim();
          if (oldRef && oldRef !== newRef) {
            const oldBill = bills.find(b => b.invoiceNumber === oldRef || b.id === oldRef);
            await stripReceiptFromBill(oldBill);
          }
        } catch { /* non-fatal */ }
      }

      if (form.againstInvoice && form.againstInvoice.trim()) {
        try {
          const bill = bills.find(b => b.invoiceNumber === form.againstInvoice.trim() || b.id === form.againstInvoice.trim());
          if (bill) {
            const priorPayments = bill.payments || [];
            const priorIdx = priorPayments.findIndex(p => (p.id && p.id === receiptId) || (receiptNo && p.receiptNo === receiptNo));
            const nextEntry = {
              id: receiptId,
              amount: paidAmount,
              date: form.date,
              mode: modeMap[form.paymentMode] || 'other',
              note: 'Receipt ' + receiptNo + (form.referenceNo ? ' · ref ' + form.referenceNo : ''),
              recordedAt: priorIdx >= 0 ? priorPayments[priorIdx].recordedAt : new Date().toISOString(),
              receiptNo,
            };
            const nextPayments = priorIdx >= 0
              ? priorPayments.map((p, i) => i === priorIdx ? nextEntry : p)
              : [...priorPayments, nextEntry];
            const newTotal = nextPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
            const nextStatus = newTotal >= (Number(bill.totalAmount) || 0) ? 'paid' : (newTotal > 0 ? 'partial' : 'unpaid');
            await saveBill({ ...bill, paidAmount: newTotal, status: nextStatus, payments: nextPayments }, { overwrite: true });

            try {
              const jnl = journalFromPayment(bill, paidAmount, form.paymentMode || form.mode || 'bank', {
                id: receiptId,
                receiptNo,
                date: form.date,
                party: form.clientName || bill.clientName,
              });
              if (jnl) await saveJournalIfLegacy(saveJournal, jnl);
            } catch (e) { console.warn('[ledger] receipt voucher journal', e); }
          }
        } catch { /* non-fatal */ }
      }

      toast('Transaction saved', 'success');
      doCloseForm();
      loadData();
      return true;
    } catch (e) {
      toast(e?.message || 'Failed to save', 'error');
      return false;
    }
  };

  const rcpGuard = useUnsavedGuard({
    active: showForm,
    snapshot: form,
    label: 'receipt / payment',
    onSave: handleSave,
    onDiscard: doCloseForm,
  });

  const closeForm = () => rcpGuard.confirmLeave(doCloseForm);

  const handleDelete = async (id) => {
    const ok = await confirmAction({
      title: 'Reverse this receipt?',
      message: 'Keeps the original receipt for audit, marks it Reversed, creates a linked Reversal Voucher (RV/...), reverses its Cash/Bank ledger entry, and updates the linked invoice.',
      confirmLabel: 'Reverse & Void',
      tone: 'warning',
    });
    if (!ok) return;
    const reasonInput = await promptAction({
      title: 'Reason for reversing receipt',
      message: 'Recorded permanently on the Reversal Voucher (RV/...) for audit trail.',
      defaultValue: 'Reversed from Receipts register',
      confirmLabel: 'Issue Reversal',
      tone: 'warning',
    });
    if (reasonInput === null) return;
    const reason = String(reasonInput).trim() || 'Reversed from Receipts register';
    try {
      const res = await reverseReceipt(id, reason);
      const rvNo = res?.reversalVoucher?.receiptNumber;
      toast(rvNo ? `Receipt reversed · Voucher ${rvNo} issued` : 'Receipt reversed & Cash/Bank updated', 'success');
      loadData();
    } catch (err) {
      toast(err?.message || 'Failed to reverse receipt', 'error');
    }
  };

  const printReceipt = (receipt) => {
    setPreviewReceipt(receipt);
    setTimeout(() => {
      const el = receiptRef.current;
      if (!el) return;
      const printWindow = window.open('', '_blank');
      // Intentionally leaving standard string concatenation for the pure HTML document string since it is not JSX
      printWindow.document.write(
        '<html><head><title>Receipt ' + receipt.receiptNo + '</title>' +
        '<style>' +
        'body { font-family: "Inter", Arial, sans-serif; margin: 0; padding: 2rem; color: #1a1a2e; }' +
        '.receipt-box { max-width: 600px; margin: 0 auto; border: 2px solid #e2e8f0; border-radius: 8px; padding: 2rem; }' +
        '.receipt-header { text-align: center; margin-bottom: 1.5rem; border-bottom: 2px solid #e2e8f0; padding-bottom: 1rem; }' +
        '.receipt-title { font-size: 1.5rem; font-weight: 800; color: #0f172a; margin: 0; }' +
        '.receipt-row { display: flex; justify-content: space-between; padding: 0.5rem 0; font-size: 0.9rem; border-bottom: 1px solid #f1f5f9; }' +
        '.receipt-label { color: #64748b; font-weight: 500; }' +
        '.receipt-value { color: #1e293b; font-weight: 600; }' +
        '.receipt-amount { font-size: 1.5rem; font-weight: 800; color: #1e40af; text-align: center; margin: 1.5rem 0; padding: 1rem; background: #eff6ff; border-radius: 8px; }' +
        '.receipt-words { font-size: 0.85rem; color: #334155; font-style: italic; text-align: center; margin-bottom: 1.5rem; }' +
        '.receipt-footer { display: flex; justify-content: space-between; margin-top: 3rem; padding-top: 1rem; }' +
        '.receipt-sig { text-align: center; }' +
        '.receipt-sig-line { width: 180px; border-bottom: 1.5px solid #1e293b; margin-bottom: 0.25rem; }' +
        '.receipt-sig-label { font-size: 0.75rem; color: #64748b; }' +
        '.business-name { font-size: 1.1rem; font-weight: 700; margin-bottom: 0.25rem; }' +
        '.business-details { font-size: 0.75rem; color: #64748b; }' +
        '@media print { body { margin: 0; } .receipt-box { border: none; } }' +
        '</style></head><body>' +
        el.innerHTML +
        '<script>window.print(); window.close();</script>' +
        '</body></html>'
      );
      printWindow.document.close();
      setPreviewReceipt(null);
    }, 100);
  };

  const downloadReceiptPdf = async (receipt) => {
    try {
      const { jsPDF } = await import('jspdf');
      const ps = getPrintSettings();
      const prof = profile || {};
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
      const pageW = 210;
      const mx = 16;
      const usableW = pageW - mx * 2;
      const isVendor = receipt.paymentType === 'vendor' || receipt.direction === 'out';
      const title = isVendor ? 'PAYMENT VOUCHER' : 'PAYMENT RECEIPT';
      const rcpNo = String(receipt.receiptNumber || receipt.receiptNo || receipt.number || receipt.id || 'Receipt');
      const amt = Number(receipt.amount || receipt.paidAmount || 0) || 0;
      const tdsAmt = Number(receipt.tdsAmount || receipt.tds || 0) || 0;
      const party = String(receipt.clientName || receipt.partyName || receipt.party || '—');
      const partyAddr = String(receipt.clientAddress || receipt.partyAddress || '').trim();
      const inv = String(receipt.invoiceNumber || receipt.againstInvoice || receipt.billNumber || '').trim();
      const modeRaw = String(receipt.mode || receipt.paymentMode || '—').replace(/-/g, ' ');
      const mode = modeRaw.replace(/\b\w/g, c => c.toUpperCase());
      const refNo = String(receipt.referenceNo || receipt.utr || receipt.bankRef || '').trim();
      const rawDate = String(receipt.date || receipt.paymentDate || '');
      const dateLabel = rawDate && !Number.isNaN(new Date(rawDate).getTime())
        ? new Date(rawDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
        : (rawDate || '—');
      const safeTxt = (s) => String(s ?? '')
        .replace(/₹/g, 'Rs. ')
        .replace(/[\u2013\u2014\u2212]/g, '-')
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201c\u201d]/g, '"')
        .replace(/[^\x09\x0a\x0d\x20-\x7e]/g, ' ');
      const fmtRs = (n) => 'Rs. ' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

      // 1) Universal white-BG letterhead with logo
      let y = drawUniversalDocHeader(doc, {
        profile: prof,
        title,
        subtitle: `Receipt No.: ${rcpNo}`,
        pageW,
        marginX: mx,
        accentRgb: [30, 58, 138],
        centered: false,
      });

      // 2) Receipt Meta Strip (Receipt No. | Date | Payment Mode)
      const colW = usableW / 3;
      doc.setDrawColor(17, 24, 39);
      doc.setLineWidth(0.28);
      doc.setFillColor(248, 250, 252);
      doc.rect(mx, y, usableW, 14, 'FD');
      doc.line(mx + colW, y, mx + colW, y + 14);
      doc.line(mx + colW * 2, y, mx + colW * 2, y + 14);
      const metaItems = [
        [isVendor ? 'VOUCHER NO.' : 'RECEIPT NO.', rcpNo],
        ['DATE', dateLabel],
        ['PAYMENT MODE', mode],
      ];
      metaItems.forEach(([k, v], i) => {
        const cx = mx + i * colW + 3;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7.0); doc.setTextColor(100, 116, 139);
        doc.text(k, cx, y + 4.8);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9.0); doc.setTextColor(17, 24, 39);
        doc.text(doc.splitTextToSize(safeTxt(v), colW - 6)[0] || '—', cx, y + 10.2);
      });
      y += 20;

      // 3) Structured Particulars Table
      const rowDefs = [
        [isVendor ? 'Paid To' : 'Received With Thanks From', safeTxt(party) + (partyAddr ? `\n${safeTxt(partyAddr)}` : '')],
        ['Against Invoice / Bill', inv ? safeTxt(inv) : 'On Account / Advance'],
        ['Reference / UTR / Cheque No.', refNo ? safeTxt(refNo) : '—'],
      ];
      if (tdsAmt > 0) rowDefs.push(['TDS Deducted', fmtRs(tdsAmt)]);
      if (receipt.workOrderNo) rowDefs.push(['Work Order Ref.', safeTxt(receipt.workOrderNo)]);
      if (receipt.note) rowDefs.push(['Remarks / Narration', safeTxt(receipt.note)]);

      // Header bar
      doc.setFillColor(30, 58, 138);
      doc.rect(mx, y, usableW, 7.5, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.0); doc.setTextColor(255, 255, 255);
      doc.text('PARTICULARS', mx + 3.5, y + 5.0);
      doc.text('DETAILS', mx + 64, y + 5.0);
      y += 7.5;

      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.22);
      rowDefs.forEach(([label, val], idx) => {
        const valLines = doc.splitTextToSize(String(val || '—'), usableW - 68);
        const rh = Math.max(9.5, valLines.length * 4.4 + 4.4);
        if (idx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(mx, y, usableW, rh, 'F');
        }
        doc.rect(mx, y, usableW, rh, 'S');
        doc.line(mx + 60, y, mx + 60, y + rh);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(8.4); doc.setTextColor(51, 65, 85);
        doc.text(label, mx + 3.5, y + 6.0);
        doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal'); doc.setFontSize(8.8); doc.setTextColor(17, 24, 39);
        doc.text(valLines, mx + 64, y + 6.0);
        y += rh;
      });
      y += 6;

      // 4) Highlighted Amount Box (uses "Rs. " — never broken "¹" glyph!)
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(30, 58, 138);
      doc.setLineWidth(0.45);
      doc.rect(mx, y, usableW, 20, 'FD');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.2); doc.setTextColor(71, 85, 105);
      doc.text(isVendor ? 'TOTAL AMOUNT PAID' : 'TOTAL AMOUNT RECEIVED', mx + 5, y + 6.8);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(15, 23, 42);
      doc.text(fmtRs(amt), pageW - mx - 5, y + 12.2, { align: 'right' });

      let words = '';
      try { words = numberToWords(amt); } catch { words = ''; }
      if (words) {
        doc.setFont('helvetica', 'italic'); doc.setFontSize(8.2); doc.setTextColor(51, 65, 85);
        doc.text(doc.splitTextToSize(`Amount in Words: ${safeTxt(words)}`, usableW - 10), mx + 5, y + 16.5);
      }
      y += 28;

      // 5) Acknowledgement note on left + Universal Monochrome Signature Box on right
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(71, 85, 105);
      const ack = isVendor
        ? 'This voucher acknowledges payment released against the reference above.'
        : 'Thank you for your payment. Receipt is subject to realisation of cheque / bank transfer.';
      doc.text(doc.splitTextToSize(ack, usableW * 0.52), mx, y + 8);
      if (receipt.note) {
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(51, 65, 85);
        doc.text('Note:', mx, y + 20);
        doc.setFont('helvetica', 'normal');
        doc.text(doc.splitTextToSize(safeTxt(receipt.note), usableW * 0.52), mx, y + 24.5);
      }

      drawUniversalSignatureBox(doc, {
        profile: prof,
        ps,
        rightX: pageW - mx,
        topY: y,
        docTitle: title,
        docNumber: rcpNo,
        showStamp: true,
        stampLeftMinX: pageW / 2,
      });

      // 6) Universal Footer
      drawUniversalDocFooter(doc, { label: title, pageW, marginX: mx });
      doc.save(String(rcpNo).replace(/[/\\:*?"<>|]+/g, '-') + '.pdf');
    } catch (e) {
      console.error(e);
      printReceipt(receipt);
    }
  };


  const unpaidBills = bills.filter(b => {
    if (isCancelled(b) || isConverted(b)) return false;
    const t = String(b.invoiceType || b.data?.invoiceType || '').toLowerCase();
    if (/quotation|quote|estimate|delivery|challan|credit/.test(t)) return false;
    const st = String(b.status || '').toLowerCase();
    if (st === 'paid' || st === 'credit-adjusted' || st === 'credit-balance') return false;
    const openAmt = (Number(b.totalAmount) || 0) - (Number(b.paidAmount) || 0) - (Number(b.cnApplied) || 0);
    return openAmt > 0.01;
  });
  const clientNames = [...new Set(
    unpaidBills.map(b => b.clientName).filter(Boolean)
  )].sort();

  const previewBulk = () => {
    if (!bulkClient.trim()) { toast('Select a client', 'warning'); return; }
    const amt = parseFloat(bulkAmount);
    if (!amt || amt <= 0) { toast('Enter a valid amount', 'warning'); return; }
    const plan = planBulkAllocation(bulkClient, amt, bills);
    if (!plan.allocations.length) { toast('No open invoices for this client', 'warning'); setBulkPreview(null); return; }
    setBulkPreview(plan);
  };

  const runBulkAllocate = async () => {
    if (!bulkPreview?.allocations?.length) return;
    setBulkSaving(true);
    try {
      const modeMap = { 'Bank Transfer': 'bank-transfer', 'UPI': 'upi', 'Cash': 'cash', 'Cheque': 'cheque', 'Card': 'card', 'Other': 'other' };
      const mode = modeMap[bulkMode] || 'other';
      const today = new Date().toISOString().split('T')[0];
      for (const a of bulkPreview.allocations) {
        const bill = bills.find(b => b.id === a.billId);
        if (!bill) continue;
        const payId = 'rcp_blk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
        const savedRec = await saveReceipt({
          id: payId,
          date: today,
          clientName: bulkClient,
          amount: a.amount,
          paymentMode: bulkMode,
          againstInvoice: a.invoiceNumber,
          invoiceNumber: a.invoiceNumber,
          billId: bill.id,
          note: 'Bulk FIFO allocation',
          ownerGstin: profile?.gstin || '',
          ownerName: profile?.businessName || '',
        });
        const recNo = savedRec?.receiptNumber || savedRec?.receiptNo || payId;
        const entry = { id: payId, receiptNo: recNo, amount: a.amount, date: today, mode, note: 'Bulk FIFO allocation · ' + recNo, recordedAt: new Date().toISOString() };
        const nextPayments = [...(bill.payments || []), entry];
        const newPaid = nextPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const nextStatus = newPaid >= (Number(bill.totalAmount) || 0) - 0.01 ? 'paid' : 'partial';
        await saveBill({ ...bill, paidAmount: newPaid, status: nextStatus, payments: nextPayments }, { overwrite: true });
        try {
          const jnl = journalFromPayment(bill, Number(a.amount) || 0, bulkMode || 'bank', {
            id: payId,
            receiptNo: recNo,
            date: today,
            party: bulkClient || bill.clientName,
          });
          if (jnl) await saveJournalIfLegacy(saveJournal, jnl);
        } catch (e) { console.warn('[ledger] receipt voucher journal', e); }
      }
      if ((Number(bulkPreview.leftover) || 0) > 0.01) {
        try {
          await saveReceipt({
            date: today,
            clientName: bulkClient,
            amount: Number(bulkPreview.leftover),
            paymentMode: bulkMode,
            paymentType: 'advance',
            note: 'Bulk FIFO unallocated advance',
            ownerGstin: profile?.gstin || '',
            ownerName: profile?.businessName || '',
          });
        } catch { /* non-fatal */ }
      }
      toast('Allocated across ' + bulkPreview.allocations.length + ' invoice(s)', 'success');
      setShowBulk(false); setBulkPreview(null); setBulkClient(''); setBulkAmount('');
      loadData();
    } catch (e) { toast(e.message || 'Bulk allocation failed', 'error'); } finally { setBulkSaving(false); }
  };

  const unassignedReceipts = receipts.filter(isUnassignedToBusiness);
  const assignUnassignedReceipts = async () => {
    await Promise.all(unassignedReceipts.map(r => saveReceipt({ ...r, ownerGstin: profile?.gstin || '', ownerName: profile?.businessName || '' })));
    loadData();
  };

  return (
    <div className="dashboard-container">
      <PageHeader
        icon={<Receipt size={22} />}
        title="Receipts & Payments"
        subtitle="Log incoming client payments and outgoing vendor expenses"
      >
        <button className="btn btn-secondary" onClick={() => { setShowBulk(true); setBulkPreview(null); }}>
          <Layers size={18} /> Bulk Allocate
        </button>
        <button className="btn btn-primary" onClick={openAdd}><Plus size={18} /> New Record</button>
      </PageHeader>

      <UnassignedBanner count={unassignedReceipts.length} businessName={profile?.businessName} noun="receipt" onAssign={assignUnassignedReceipts} />

      <div className="list-module-toolbar glass-panel" style={{ marginBottom: '0.5rem', padding: '0.45rem 0.65rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', width: '100%' }}>
          <div className="search-box" style={{ flex: '1 1 auto', minWidth: 140, maxWidth: 'none' }}>
            <Search size={16} className="search-icon" />
            <input
              type="text"
              className="search-input"
              style={{ width: '100%' }}
              placeholder="Search receipt no, party, reference..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          {search ? (
            <button type="button" className="icon-btn icon-btn-red" onClick={() => setSearch('')} title="Clear"><X size={14} /></button>
          ) : null}
        </div>
      </div>

      {/* Bulk FIFO Modal */}
      {showBulk && (
        <div className="modal-overlay" onClick={() => !bulkSaving && setShowBulk(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '560px' }}>
            <h3 className="section-title">Bulk FIFO Payment Allocation</h3>
            <p style={{ color: '#64748b', fontSize: '0.9rem', marginBottom: '1rem' }}>Enter a lump-sum amount to automatically apply against the client’s oldest open invoices.</p>
            <div className="form-group">
              <label className="form-label">Client</label>
              <select className="form-input" value={bulkClient} onChange={e => { setBulkClient(e.target.value); setBulkPreview(null); }}>
                <option value="">Select client with open invoices</option>
                {clientNames.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Amount received (₹)</label>
              <input type="number" className="form-input" value={bulkAmount} onChange={e => { setBulkAmount(e.target.value); setBulkPreview(null); }} min="0" step="0.01" />
            </div>
            <div className="form-group">
              <label className="form-label">Payment mode</label>
              <select className="form-input" value={bulkMode} onChange={e => setBulkMode(e.target.value)}>
                {PAYMENT_MODES.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <button type="button" className="btn btn-secondary" onClick={previewBulk} style={{ marginBottom: '1rem' }}>Preview allocation</button>
            {bulkPreview && (
              <div style={{ background: '#f8fafc', borderRadius: 8, padding: '0.75rem', marginBottom: '1rem', maxHeight: 200, overflowY: 'auto' }}>
                {bulkPreview.allocations.map(a => (
                  <div key={a.billId} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', padding: '0.25rem 0' }}>
                    <span>{a.invoiceNumber}</span>
                    <span>₹{a.amount.toLocaleString('en-IN')} → {a.newStatus}</span>
                  </div>
                ))}
                {bulkPreview.leftover > 0.01 && <div style={{ marginTop: 6, color: '#d97706', fontWeight: 600 }}>Leftover (credit): ₹{bulkPreview.leftover.toLocaleString('en-IN')}</div>}
              </div>
            )}
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" disabled={bulkSaving} onClick={() => setShowBulk(false)}>Cancel</button>
              <button className="btn btn-primary" disabled={bulkSaving || !bulkPreview?.allocations?.length} onClick={runBulkAllocate}>
                {bulkSaving ? 'Allocating…' : 'Allocate now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Primary Form Modal */}
      {rcpGuard.modal}
      {showForm && (
        <div className="modal-overlay" onClick={closeForm}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '800px' }}>
            <div style={{ marginBottom: '1rem' }}>
              <h3 className="section-title" style={{ margin: 0 }}>{editingId ? 'Edit transaction' : 'Record transaction'}</h3>
              <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--text-muted, #64748b)' }}>
                Receipts, advances, and vendor outflows in one place
              </p>
            </div>
            
            {/* Transaction Type — segmented premium tabs */}
            <div className="form-group" style={{ marginBottom: '1.15rem' }}>
              <label className="form-label" style={{ marginBottom: 8 }}>Transaction type</label>
              <div
                role="tablist"
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr 1fr',
                  gap: 6,
                  padding: 4,
                  borderRadius: 12,
                  background: 'var(--bg-secondary, #f1f5f9)',
                  border: '1px solid var(--border, #e2e8f0)',
                }}
              >
                {[
                  { id: 'invoice', label: 'Invoice payment', hint: 'Against open invoice', tone: 'in' },
                  { id: 'advance', label: 'Customer advance', hint: 'Before work / credit', tone: 'in' },
                  { id: 'vendor', label: 'Vendor payment', hint: 'Outflow to supplier', tone: 'out' },
                ].map(tab => {
                  const active = form.paymentType === tab.id;
                  const out = tab.tone === 'out';
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleTypeChange(tab.id)}
                      style={{
                        padding: '0.65rem 0.7rem',
                        borderRadius: 9,
                        border: active
                          ? (out ? '1.5px solid #fecaca' : '1.5px solid #bfdbfe')
                          : '1.5px solid transparent',
                        background: active
                          ? (out ? 'linear-gradient(180deg,#fff,#fef2f2)' : 'linear-gradient(180deg,#fff,#eff6ff)')
                          : 'transparent',
                        boxShadow: active ? '0 1px 3px rgba(15,23,42,0.08)' : 'none',
                        textAlign: 'left',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <div style={{
                        fontWeight: 700,
                        fontSize: '0.82rem',
                        color: active ? (out ? '#b91c1c' : '#1d4ed8') : 'var(--text, #334155)',
                        marginBottom: 2,
                      }}>{tab.label}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted, #94a3b8)', lineHeight: 1.3 }}>{tab.hint}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick select — unpaid invoices (invoice type only) */}
            {form.paymentType === 'invoice' && unpaidBills.length > 0 && !form.againstInvoice && (
              <div style={{
                marginBottom: '1.15rem',
                padding: '0.85rem 0.9rem',
                background: 'linear-gradient(180deg, #f8fafc 0%, #fff 100%)',
                borderRadius: 12,
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 8 }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#64748b' }}>
                      Quick select
                    </div>
                    <div style={{ fontSize: '0.8rem', color: '#334155', fontWeight: 600 }}>Open invoices — click to fill party & amount</div>
                  </div>
                  <span style={{
                    fontSize: '0.72rem', fontWeight: 700, padding: '3px 8px', borderRadius: 999,
                    background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe',
                  }}>{unpaidBills.length} open</span>
                </div>
                <div style={{ maxHeight: 180, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {unpaidBills.slice(0, 12).map(bill => {
                    const due = Math.max(0, (Number(bill.totalAmount) || 0) - (Number(bill.paidAmount) || 0));
                    const st = String(bill.status || 'unpaid').toLowerCase();
                    const stColor = st === 'overdue' ? '#b91c1c' : st === 'partial' ? '#b45309' : '#1d4ed8';
                    const stBg = st === 'overdue' ? '#fef2f2' : st === 'partial' ? '#fffbeb' : '#eff6ff';
                    return (
                      <button
                        key={bill.id}
                        type="button"
                        onClick={() => selectInvoice(bill)}
                        style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                          width: '100%', textAlign: 'left', cursor: 'pointer',
                          padding: '0.55rem 0.7rem', borderRadius: 10,
                          border: '1px solid #e2e8f0', background: '#fff',
                          transition: 'border-color 0.12s, box-shadow 0.12s',
                        }}
                        onMouseEnter={e => { e.currentTarget.style.borderColor = '#93c5fd'; e.currentTarget.style.boxShadow = '0 2px 8px rgba(37,99,235,0.08)'; }}
                        onMouseLeave={e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.boxShadow = 'none'; }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 650, fontSize: '0.86rem', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {bill.clientName || '—'}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '0.72rem', color: '#64748b', fontFamily: 'ui-monospace, monospace' }}>{bill.invoiceNumber}</span>
                            <span style={{ fontSize: '0.65rem', fontWeight: 700, padding: '1px 6px', borderRadius: 999, background: stBg, color: stColor, textTransform: 'capitalize' }}>{st}</span>
                          </div>
                        </div>
                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div style={{ fontWeight: 750, fontSize: '0.9rem', color: '#0f172a' }}>{formatCurrency(due)}</div>
                          <div style={{ fontSize: '0.65rem', color: '#94a3b8' }}>due</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {form.paymentType === 'invoice' && form.againstInvoice && (
              <div style={{
                marginBottom: '1rem', padding: '0.55rem 0.75rem', borderRadius: 10,
                background: '#ecfdf5', border: '1px solid #a7f3d0',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: '0.82rem',
              }}>
                <span style={{ color: '#047857' }}>
                  Linked to <strong>{form.againstInvoice}</strong>
                  {form.clientName ? <> · {form.clientName}</> : null}
                </span>
                <button type="button" className="btn btn-sm btn-secondary" style={{ fontSize: '0.72rem', padding: '2px 8px' }}
                  onClick={() => updateField('againstInvoice', '')}>Change</button>
              </div>
            )}

            {/* Tight 3-line grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.75rem' }}>
              {/* --- LINE 1 --- */}
              <div className="form-group" style={{ gridColumn: 'span 2', marginBottom: 0 }}>
                <label className="form-label">
                  {form.paymentType === 'vendor' ? 'Paid To (Vendor Name) *' : 'Received From (Client Name) *'}
                </label>
                <input type="text" className="form-input" list="rcpt-party-list" value={form.clientName} onChange={e => updateField('clientName', e.target.value)} placeholder={form.paymentType === 'vendor' ? 'Select or type vendor...' : 'Select or type client name...'} />
                <datalist id="rcpt-party-list">
                  {(form.paymentType === 'vendor' ? vendorsList : clientsList).map(p => (
                    <option key={p.id} value={p.name}>{p.gstin || p.city || ''}</option>
                  ))}
                </datalist>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Amount *</label>
                <input type="number" className="form-input" value={form.amount} onChange={e => updateField('amount', e.target.value)} min="0" placeholder="0.00" />
              </div>
              
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Date</label>
                <input type="date" className="form-input" value={form.date} onChange={e => updateField('date', e.target.value)} />
              </div>

              {/* --- LINE 2 --- */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Payment Mode</label>
                <select className="form-input" value={form.paymentMode} onChange={e => updateField('paymentMode', e.target.value)}>
                  {PAYMENT_MODES.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Reference No (Txn ID)</label>
                <input type="text" className="form-input" value={form.referenceNo} onChange={e => updateField('referenceNo', e.target.value)} placeholder="UTR or Cheque" />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Receipt No</label>
                <input type="text" className="form-input" value={form.receiptNo} onChange={e => updateField('receiptNo', e.target.value)} />
              </div>

              {/* Conditional 4th Column on Line 2 */}
              {(form.paymentType === 'invoice' || form.paymentType === 'vendor') ? (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">{form.paymentType === 'vendor' ? 'Against Bill No' : 'Against Invoice No'}</label>
                  <input type="text" className="form-input" value={form.againstInvoice} onChange={e => updateField('againstInvoice', e.target.value)} placeholder="e.g. INV/26-27/001" />
                </div>
              ) : (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Site / Location</label>
                  <input className="form-input" value={form.site || ''} onChange={e => updateField('site', e.target.value)} placeholder="Optional" />
                </div>
              )}

              {/* --- LINE 3 --- */}
              {(form.paymentType === 'advance' || form.paymentType === 'vendor') && (
                <>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Work Order Link</label>
                    <select className="form-input" value={form.workOrderId || ''}
                      onChange={e => {
                        const id = e.target.value;
                        const wo = workOrders.find(w => w.id === id);
                        updateField('workOrderId', id);
                        const cc = resolveWoCostCenter(wo); if (cc) updateField('costCenterId', cc);
                        const st = resolveWoSite(wo); if (st) updateField('site', st);
                        if (wo?.site) updateField('site', wo.site);
                        if (wo?.woNumber) updateField('workOrderNo', wo.woNumber);
                      }}>
                      <option value="">— Optional WO —</option>
                      {workOrders.map(wo => (
                        <option key={wo.id} value={wo.id}>{wo.woNumber} — {wo.clientName || ''}</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Cost Center</label>
                    <select className="form-input" value={form.costCenterId || ''}
                      onChange={e => updateField('costCenterId', e.target.value)}>
                      <option value="">— Optional —</option>
                      {costCenters.map(cc => (
                        <option key={cc.id || cc.name} value={cc.id || cc.name}>{cc.name || cc.id}</option>
                      ))}
                    </select>
                  </div>

                  {form.paymentType === 'vendor' && (
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Site / Location</label>
                      <input className="form-input" value={form.site || ''} onChange={e => updateField('site', e.target.value)} placeholder="Optional" />
                    </div>
                  )}
                </>
              )}

              {/* Note field dynamically stretches to fill remaining space */}
              <div className="form-group" style={{ gridColumn: form.paymentType === 'invoice' ? 'span 4' : (form.paymentType === 'advance' ? 'span 2' : 'span 1'), marginBottom: 0 }}>
                <label className="form-label">Internal Note</label>
                <input type="text" className="form-input" value={form.note} onChange={e => updateField('note', e.target.value)} placeholder="Any extra details..." />
              </div>
            </div>

            <div className="flex gap-2 justify-end mt-6 pt-4 border-t border-slate-200">
              <button className="btn btn-secondary" onClick={closeForm}>Cancel</button>
              <button className="btn btn-primary" onClick={handleSave}>Save Record</button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden receipt for printing */}
      {previewReceipt && (
        <div style={{ position: 'absolute', left: '-9999px' }} ref={receiptRef}>
          <div className="receipt-box">
            <div className="receipt-header">
              <p className="business-name">{profile.businessName || 'Your Business'}</p>
              <p className="business-details">{profile.address}</p>
              {profile.gstin && <p className="business-details">GSTIN: {profile.gstin}</p>}
              <h2 className="receipt-title">{previewReceipt.paymentType === 'vendor' ? 'PAYMENT VOUCHER' : 'PAYMENT RECEIPT'}</h2>
            </div>
            <div className="receipt-row"><span className="receipt-label">Receipt No:</span><span className="receipt-value">{previewReceipt.receiptNo}</span></div>
            <div className="receipt-row"><span className="receipt-label">Date:</span><span className="receipt-value">{new Date(previewReceipt.date).toLocaleDateString('en-IN')}</span></div>
            <div className="receipt-row"><span className="receipt-label">{previewReceipt.paymentType === 'vendor' ? 'Paid To:' : 'Received From:'}</span><span className="receipt-value">{previewReceipt.clientName}</span></div>
            <div className="receipt-row"><span className="receipt-label">Payment Mode:</span><span className="receipt-value">{previewReceipt.paymentMode}</span></div>
            {previewReceipt.referenceNo && <div className="receipt-row"><span className="receipt-label">Reference No:</span><span className="receipt-value">{previewReceipt.referenceNo}</span></div>}
            {previewReceipt.againstInvoice && <div className="receipt-row"><span className="receipt-label">Against Doc:</span><span className="receipt-value">{previewReceipt.againstInvoice}</span></div>}
            <div className="receipt-amount">{formatCurrency(Math.abs(previewReceipt.amount))}</div>
            <p className="receipt-words">{numberToWords(Math.abs(previewReceipt.amount))}</p>
            {previewReceipt.note && <p style={{ fontSize: '0.85rem', color: '#64748b' }}>Note: {previewReceipt.note}</p>}
            <div className="receipt-footer">
              <div className="receipt-sig"><div className="receipt-sig-line"></div><span className="receipt-sig-label">Recorded By</span></div>
              <div className="receipt-sig"><div className="receipt-sig-line"></div><span className="receipt-sig-label">Authorized Signatory</span></div>
            </div>
          </div>
        </div>
      )}

      {/* Receipts Table */}
      <div className="list-module receipts-list-module glass-panel">
                {filtered.length === 0 ? (
          <div className="empty-state">
            <Receipt size={48} />
            <p>{receipts.length === 0 ? 'No transactions recorded yet.' : 'No transactions match your search.'}</p>
            {receipts.length === 0 && <button className="btn btn-primary" onClick={openAdd}><Plus size={18} /> Record Transaction</button>}
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table" style={{ minWidth: '700px' }}>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Receipt No</th>
                  <th>Type</th>
                  <th>Party Name</th>
                  <th>Linked Doc</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                  <th>Mode</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(rcp => {
                  const isReversal = !!(rcp.isReversal || rcp.voucherType === 'reversal' || rcp.type === 'receipt-reversal');
                  const isReversed = !!(rcp.isReversed || String(rcp.status || '').toLowerCase() === 'reversed');
                  const isOut = rcp.direction === 'out' || rcp.paymentType === 'vendor';
                  return (
                  <tr key={rcp.id} style={isReversed ? { opacity: 0.68 } : (isReversal ? { background: 'rgba(245,158,11,0.06)' } : undefined)}>
                    <td className="text-muted">{rcp.date ? new Date(rcp.date).toLocaleDateString('en-IN') : ''}</td>
                    <td>
                      <span className="invoice-badge">{rcp.receiptNo || rcp.receiptNumber}</span>
                      {isReversed && rcp.reversalVoucherNumber && (
                        <div style={{ fontSize: '0.68rem', color: '#b45309', marginTop: 2 }}>Reversed by {rcp.reversalVoucherNumber}</div>
                      )}
                      {isReversal && rcp.originalReceiptNumber && (
                        <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: 2 }}>Reverses {rcp.originalReceiptNumber}</div>
                      )}
                    </td>
                    <td>
                      {isReversal ? (
                        <span className="badge" style={{ background: 'rgba(245,158,11,0.16)', color: '#b45309' }}>Reversal Voucher</span>
                      ) : isReversed ? (
                        <span className="badge" style={{ background: 'rgba(100,116,139,0.15)', color: '#475569' }}>Reversed</span>
                      ) : (
                        <span className="badge" style={{ background: isOut ? 'rgba(220,38,38,0.1)' : 'rgba(16,185,129,0.1)', color: isOut ? '#dc2626' : '#059669' }}>
                          {rcp.paymentType === 'vendor' ? 'Outflow (Vendor)' : rcp.paymentType === 'advance' ? 'Advance In' : 'Invoice Payment In'}
                        </span>
                      )}
                    </td>
                    <td className="font-medium">{rcp.clientName}</td>
                    <td className="text-muted">{rcp.againstInvoice || rcp.workOrderNo || '-'}</td>
                    <td style={{ textAlign: 'right' }} className="font-bold">
                      <span style={{
                        color: isReversed ? '#64748b' : (isReversal ? '#b45309' : (isOut ? '#dc2626' : '#1e293b')),
                        textDecoration: isReversed ? 'line-through' : 'none',
                      }}>
                        {isOut ? '-' : '+'}{formatCurrency(Math.abs(rcp.amount))}
                      </span>
                    </td>
                    <td className="text-muted">{rcp.paymentMode || rcp.mode}</td>
                    <td>
                      <div className="table-actions">
                        <button className="icon-btn icon-btn-blue" onClick={() => downloadReceiptPdf(rcp)} title="Download PDF"><Printer size={15} /></button>
                        {!isReversed && !isReversal && (
                          <>
                            <button className="icon-btn" onClick={() => openEdit(rcp)} title="Edit"><Pencil size={15} /></button>
                            <button className="icon-btn icon-btn-red" onClick={() => handleDelete(rcp.id)} title="Reverse & Void (keeps audit trail)"><Trash2 size={15} /></button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )})}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}