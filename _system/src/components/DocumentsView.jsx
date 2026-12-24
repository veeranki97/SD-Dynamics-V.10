import { useState, useEffect, useMemo } from 'react';
import { FileText, Zap, Plus, Download, Trash2, Edit3, Save, X } from 'lucide-react';
import PageHeader from './PageHeader';
import { getProfile, getAllClients, getAllWorkOrders, apiFetch } from '../store';
import { getPrintSettings, drawUniversalDocHeader, drawUniversalSignatureBox, drawUniversalDocFooter } from '../utils/printSettings';
import { confirmAction } from './ConfirmModal';
import { toast } from './Toast';

function currentFyLabel() {
  const d = new Date();
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-${String(y + 1).slice(-2)}`;
}

function nextRefNumber(docs, docType, prefix, startNum = 1) {
  const fy = currentFyLabel();
  const pfx = String(prefix || (docType === 'bdv' ? 'BDV' : 'LTR')).replace(/\/+$/, '');
  const fullPrefix = `${pfx}/${fy}/`;
  let maxN = Math.max(0, Number(startNum) - 1);
  for (const d of docs) {
    if (d.docType !== docType) continue;
    const rn = String(d.refNumber || '');
    if (!rn.startsWith(fullPrefix)) continue;
    const tail = parseInt(rn.slice(fullPrefix.length), 10);
    if (Number.isFinite(tail) && tail > maxN) maxN = tail;
  }
  return `${fullPrefix}${String(maxN + 1).padStart(3, '0')}`;
}

function emptyLetter(refNumber, profile) {
  return {
    id: '',
    docType: 'letter',
    prefix: 'LTR',
    refNumber,
    date: new Date().toISOString().split('T')[0],
    addressee: 'TO WHOMSOEVER IT MAY CONCERN',
    subject: '',
    body: '',
    notes: '',
    place: [profile?.city, profile?.state].filter(Boolean).join(', '),
    tableHeaders: [],
    tableRows: [],
  };
}

function emptyBdv(refNumber) {
  const today = new Date().toISOString().split('T')[0];
  const nextYear = new Date();
  nextYear.setFullYear(nextYear.getFullYear() + 1);
  nextYear.setDate(nextYear.getDate() - 1);
  return {
    id: '',
    docType: 'bdv',
    prefix: 'BDV',
    refNumber,
    date: today,
    clientName: '',
    woNumber: '',
    customerName: '',
    address: '',
    transformerLocation: '',
    transformerMake: '',
    capacity: '',
    voltage: '',
    serialNo: '',
    mfgYear: '',
    oilCapacity: '',
    testDate: today,
    nextDueDate: nextYear.toISOString().split('T')[0],
    equipMake: 'NMC, Range 0-100 kV AC',
    equipType: 'Manual',
    calibrationCertNo: '',
    gapMm: '2.5 mm gap',
    sample1Before: '',
    sample2After: '',
    remarks: 'The Di-Electric Strength of the Oil is Satisfactory.',
    witnessedByCompany: '',
    witnessedByName: '',
    witnessedByRole: '(Site In-Charge)',
    verifiedByCompany: '',
    verifiedByName: '',
    verifiedByRole: '(Site Engineer)',
  };
}

const cleanPdfSafe = (s) => String(s ?? '')
  .replace(/₹/g, 'Rs. ')
  .replace(/[\u2013\u2014\u2212]/g, '-')
  .replace(/[\u2018\u2019]/g, "'")
  .replace(/[\u201c\u201d]/g, '"')
  .replace(/[\u2022]/g, '-')
  .replace(/[^\x09\x0a\x0d\x20-\x7e]/g, ' ');

async function downloadLetterPdf(docData, profile) {
  const { jsPDF } = await import('jspdf');
  const ps = getPrintSettings();
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = 210, marginX = 16, usableW = pageW - marginX * 2;
  let y = drawUniversalDocHeader(pdf, {
    profile,
    title: '',
    pageW,
    marginX,
    accentRgb: [30, 58, 138],
    centered: false,
  });

  // Ref No & Date line
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.5); pdf.setTextColor(17, 24, 39);
  pdf.text(`Ref. No.: ${docData.refNumber || '—'}`, marginX, y + 3);
  const dStr = docData.date ? new Date(docData.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }) : '';
  pdf.text(`Date: ${dStr}`, pageW - marginX, y + 3, { align: 'right' });
  y += 12;

  if (docData.addressee) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10.5); pdf.setTextColor(17, 24, 39);
    pdf.text(docData.addressee.toUpperCase(), pageW / 2, y, { align: 'center' });
    const aw = pdf.getTextWidth(docData.addressee.toUpperCase());
    pdf.setDrawColor(17, 24, 39); pdf.setLineWidth(0.3);
    pdf.line(pageW / 2 - aw / 2, y + 1.1, pageW / 2 + aw / 2, y + 1.1);
    y += 9;
  }

  if (docData.subject) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9.5); pdf.setTextColor(17, 24, 39);
    const sLines = pdf.splitTextToSize(`Subject: ${cleanPdfSafe(docData.subject)}`, usableW - 10);
    pdf.text(sLines, pageW / 2, y, { align: 'center' });
    y += sLines.length * 4.5 + 6;
  }

  // Body paragraphs (sanitized so ₹ never turns into ¹ with broken kerning)
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5); pdf.setTextColor(30, 41, 59);
  const paras = cleanPdfSafe(docData.body || '').split(/\n\n+/);
  for (const para of paras) {
    if (!para.trim()) continue;
    const lines = pdf.splitTextToSize(para.trim(), usableW);
    if (y + lines.length * 4.6 > 245) { pdf.addPage(); y = 20; }
    pdf.text(lines, marginX, y);
    y += lines.length * 4.7 + 3.6;
  }

  // Optional structured table (e.g. Nil Turnover Certificate table)
  if (Array.isArray(docData.tableHeaders) && docData.tableHeaders.length && Array.isArray(docData.tableRows) && docData.tableRows.length) {
    y += 2;
    const nCols = docData.tableHeaders.length;
    const cw = usableW / nCols;
    pdf.setFillColor(30, 58, 138);
    pdf.rect(marginX, y, usableW, 8, 'F');
    pdf.setDrawColor(30, 58, 138); pdf.setLineWidth(0.25);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.6); pdf.setTextColor(255);
    docData.tableHeaders.forEach((h, i) => {
      pdf.text(cleanPdfSafe(h), marginX + i * cw + cw / 2, y + 5.2, { align: 'center' });
    });
    y += 8;
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5); pdf.setTextColor(17, 24, 39);
    for (const row of docData.tableRows) {
      const wrappedCols = docData.tableHeaders.map((_, i) => pdf.splitTextToSize(cleanPdfSafe(row[i] ?? ''), cw - 3));
      const maxL = Math.max(1, ...wrappedCols.map(c => c.length));
      const rh = Math.max(7, maxL * 3.8 + 3);
      if (y + rh > 250) { pdf.addPage(); y = 20; }
      pdf.setDrawColor(148, 163, 184);
      pdf.rect(marginX, y, usableW, rh, 'S');
      wrappedCols.forEach((wc, i) => {
        if (i > 0) pdf.line(marginX + i * cw, y, marginX + i * cw, y + rh);
        pdf.text(wc, marginX + i * cw + cw / 2, y + 4.4, { align: 'center' });
      });
      y += rh;
    }
    y += 5;
  }

  if (docData.notes && docData.notes.trim()) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.8); pdf.setTextColor(30, 58, 138);
    pdf.text('Notes:', marginX, y);
    y += 4.6;
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.6); pdf.setTextColor(51, 65, 85);
    const nLines = pdf.splitTextToSize(cleanPdfSafe(docData.notes).trim(), usableW);
    pdf.text(nLines, marginX, y);
    y += nLines.length * 4.2 + 4;
  }

  // Signature block (universal monochrome box) + Place/Date on left
  const sigTopY = Math.min(Math.max(y + 8, 212), 232);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.2); pdf.setTextColor(51, 65, 85);
  pdf.text(`Date: ${dStr}`, marginX, sigTopY + 18);
  if (docData.place) pdf.text(`Place: ${docData.place}`, marginX, sigTopY + 23);

  drawUniversalSignatureBox(pdf, {
    profile,
    ps,
    rightX: pageW - marginX,
    topY: sigTopY,
    docTitle: 'OFFICIAL LETTER',
    docNumber: docData.refNumber || '',
    showStamp: true,
    stampLeftMinX: pageW / 2,
  });

  drawUniversalDocFooter(pdf, { label: 'Official Letter', pageW, marginX });
  pdf.save(`${String(docData.refNumber || 'Letter').replace(/[/\\:*?"<>|]+/g, '-')}.pdf`);
}

async function downloadBdvPdf(docData, profile) {
  const { jsPDF } = await import('jspdf');
  const ps = getPrintSettings();
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = 210, marginX = 14, usableW = pageW - marginX * 2;
  let y = drawUniversalDocHeader(pdf, {
    profile,
    title: 'TEST CERTIFICATE',
    subtitle: `Cert. No.: ${docData.refNumber || ''}`,
    pageW,
    marginX,
    accentRgb: [30, 58, 138],
  });

  // Top 3-column summary box (Client | W.O. No. | Certificate No.)
  const c1 = usableW * 0.44, c2 = usableW * 0.32, c3 = usableW * 0.24;
  pdf.setDrawColor(17, 24, 39); pdf.setLineWidth(0.28);
  pdf.rect(marginX, y, usableW, 13, 'S');
  pdf.line(marginX + c1, y, marginX + c1, y + 13);
  pdf.line(marginX + c1 + c2, y, marginX + c1 + c2, y + 13);
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.4); pdf.setTextColor(71, 85, 105);
  pdf.text('Client:', marginX + 2.5, y + 4.2);
  pdf.text('W.O. No.:', marginX + c1 + 2.5, y + 4.2);
  pdf.text('Certificate No.:', marginX + c1 + c2 + 2.5, y + 4.2);
  pdf.setTextColor(17, 24, 39); pdf.setFontSize(8.2);
  pdf.text(pdf.splitTextToSize(docData.clientName || '—', c1 - 4), marginX + 2.5, y + 8.6);
  pdf.text(pdf.splitTextToSize(docData.woNumber || '—', c2 - 4), marginX + c1 + 2.5, y + 8.6);
  pdf.text(String(docData.refNumber || '—'), marginX + c1 + c2 + 2.5, y + 8.6);
  y += 19;

  // Title
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(12); pdf.setTextColor(17, 24, 39);
  pdf.text('Transformer Oil Test Report', pageW / 2, y, { align: 'center' });
  const tw = pdf.getTextWidth('Transformer Oil Test Report');
  pdf.setLineWidth(0.35);
  pdf.line(pageW / 2 - tw / 2, y + 1.2, pageW / 2 + tw / 2, y + 1.2);
  y += 8;

  const kvRow = (k, v, boldVal = false) => {
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.8); pdf.setTextColor(30, 41, 59);
    pdf.text(k, marginX + 2, y);
    pdf.setFont('helvetica', boldVal ? 'bold' : 'normal');
    const lines = pdf.splitTextToSize(`:  ${v || '—'}`, usableW - 76);
    pdf.text(lines, marginX + 72, y);
    y += Math.max(6.4, lines.length * 4.4 + 2.0);
  };

  kvRow('Customer Name', docData.customerName || docData.clientName, true);
  kvRow('Address', docData.address);
  kvRow('Transformer Location', docData.transformerLocation);
  kvRow('Transformer Make', docData.transformerMake);
  kvRow('Capacity', docData.capacity);
  kvRow('Voltage', docData.voltage);
  kvRow('Serial No.', docData.serialNo);
  kvRow('Year of Manufacturing', docData.mfgYear);
  kvRow('Oil Capacity', docData.oilCapacity);
  kvRow('Date of BDV Test', docData.testDate ? new Date(docData.testDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
  kvRow('Next Due Date of Test', docData.nextDueDate ? new Date(docData.nextDueDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

  y += 2;
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9.2); pdf.setTextColor(30, 58, 138);
  pdf.text('Testing Equipment Details:', marginX + 2, y);
  y += 6.2;
  kvRow('Make & Range', docData.equipMake);
  kvRow('Type & Calibration Cert.', [docData.equipType, docData.calibrationCertNo ? `Cal. Cert: ${docData.calibrationCertNo}` : ''].filter(Boolean).join(', '));

  y += 2;
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9.2); pdf.setTextColor(30, 58, 138);
  pdf.text('Test Results:', marginX + 2, y);
  y += 6.2;
  kvRow('Breakdown Voltage', `-------- ${docData.gapMm || 'across 2.5 mm gap'} --------`);
  kvRow('Sample No. 1 (Before BDV)', docData.sample1Before, true);
  kvRow('Sample No. 2 (After BDV)', docData.sample2After, true);
  kvRow('Remarks', docData.remarks);

  y += 2;
  pdf.setFont('helvetica', 'italic'); pdf.setFontSize(7.5); pdf.setTextColor(71, 85, 105);
  const noteLines = pdf.splitTextToSize('Note: As per IS 335 Indian Standard, Di-Electric Strength of the Oil should be 40 kV One Minute Withstand for 11 kV System, 50 kV for 22 kV System, and 60 kV for 33 kV System.', usableW - 4);
  pdf.text(noteLines, marginX + 2, y);
  y += noteLines.length * 3.8 + 8;

  // 3-column Sign-Off Box (Tested By / Witnessed By / Verified By)
  const boxH = 34;
  const sigTop = Math.max(y, 232);
  const cw3 = usableW / 3;
  pdf.setDrawColor(17, 24, 39); pdf.setLineWidth(0.28);
  pdf.rect(marginX, sigTop, usableW, boxH, 'S');
  pdf.line(marginX + cw3, sigTop, marginX + cw3, sigTop + boxH);
  pdf.line(marginX + cw3 * 2, sigTop, marginX + cw3 * 2, sigTop + boxH);

  const cols3 = [
    { head: `TESTED BY: ${String(profile?.businessName || 'M/S').toUpperCase()}`, name: ps.signatureName || 'Testing Engineer', role: 'Testing & Commissioning Engineer', isSelf: true },
    { head: `WITNESSED BY: ${String(docData.witnessedByCompany || '').toUpperCase()}`, name: docData.witnessedByName || '', role: docData.witnessedByRole || '(Site In-Charge)' },
    { head: `VERIFIED BY: ${String(docData.verifiedByCompany || '').toUpperCase()}`, name: docData.verifiedByName || '', role: docData.verifiedByRole || '(Site Engineer)' },
  ];
  cols3.forEach((c, i) => {
    const x0 = marginX + i * cw3 + 2.5;
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(6.9); pdf.setTextColor(17, 24, 39);
    pdf.text(pdf.splitTextToSize(c.head, cw3 - 5), x0, sigTop + 4.8);
    if (c.isSelf && profile?.signature && String(profile.signature).startsWith('data:image/')) {
      try {
        pdf.addImage(profile.signature, 'PNG', x0, sigTop + 11, 24, 10);
      } catch { /* skip */ }
    }
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.6); pdf.setTextColor(17, 24, 39);
    if (c.name) {
      pdf.text(c.name, x0, sigTop + 27);
    } else {
      pdf.setDrawColor(148, 163, 184); pdf.setLineWidth(0.25);
      pdf.line(x0, sigTop + 26.8, x0 + cw3 - 10, sigTop + 26.8);
    }
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.7); pdf.setTextColor(71, 85, 105);
    pdf.text(c.role || '', x0, sigTop + 31);
  });

  drawUniversalDocFooter(pdf, { label: 'Transformer Oil BDV Test Report', pageW, marginX, showJurisdiction: false });
  pdf.save(`${String(docData.refNumber || 'BDV-Report').replace(/[/\\:*?"<>|]+/g, '-')}.pdf`);
}

export default function DocumentsView() {
  const [tab, setTab] = useState('letter');
  const [docs, setDocs] = useState([]);
  const [profile, setProfile] = useState({});
  const [clients, setClients] = useState([]);
  const [workOrders, setWorkOrders] = useState([]);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [prefix, setPrefix] = useState('LTR');
  const [startNum, setStartNum] = useState(1);

  const loadAll = async () => {
    try {
      const [dList, prof, cls, wos] = await Promise.all([
        apiFetch('/api/documents').catch(() => []),
        getProfile().catch(() => ({})),
        getAllClients().catch(() => []),
        getAllWorkOrders().catch(() => []),
      ]);
      setDocs(Array.isArray(dList) ? dList : []);
      setProfile(prof || {});
      setClients(Array.isArray(cls) ? cls : []);
      setWorkOrders(Array.isArray(wos) ? wos : []);
    } catch { /* ignore */ }
  };

  useEffect(() => { loadAll(); }, []);

  useEffect(() => {
    setPrefix(tab === 'bdv' ? 'BDV' : 'LTR');
  }, [tab]);

  const filtered = useMemo(() => docs.filter(d => d.docType === tab), [docs, tab]);

  const startNew = () => {
    const ref = nextRefNumber(docs, tab, prefix, startNum);
    setEditing(tab === 'bdv' ? emptyBdv(ref) : emptyLetter(ref, profile));
  };

  const handleSave = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const res = await apiFetch('/api/documents', {
        method: 'POST',
        body: JSON.stringify(editing),
      });
      if (res?.success) {
        toast(`${tab === 'bdv' ? 'BDV report' : 'Letter'} ${editing.refNumber} saved`, 'success');
        setEditing(null);
        await loadAll();
      } else {
        toast(res?.error || 'Failed to save', 'error');
      }
    } catch (e) {
      toast(e?.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (docItem) => {
    if (!await confirmAction({
      title: `Delete ${docItem.refNumber || 'document'}?`,
      message: 'This document will be soft-deleted and removed from the active list.',
      confirmLabel: 'Delete',
      tone: 'danger',
    })) return;
    try {
      await apiFetch(`/api/documents/${encodeURIComponent(docItem.id)}`, { method: 'DELETE' });
      toast('Deleted', 'success');
      await loadAll();
    } catch (e) {
      toast(e?.message || 'Delete failed', 'error');
    }
  };

  const addSampleNilTable = () => {
    setEditing(prev => ({
      ...prev,
      addressee: 'TO WHOMSOEVER IT MAY CONCERN',
      subject: prev.subject || 'Certificate of Nil Turnover & Non-Applicability of Financial Statements / ITRs',
      tableHeaders: ['Financial Year', 'Gross Turnover', 'Balance Sheet / P&L', 'ITR Status', 'Remarks'],
      tableRows: [
        ['F.Y. 2023-24', 'Nil (Rs. 0.00)', 'Not Applicable', 'Not Applicable', 'Firm not in existence'],
        ['F.Y. 2024-25', 'Nil (Rs. 0.00)', 'Not Applicable', 'Not Applicable', 'Firm not in existence'],
        ['F.Y. 2025-26', 'Nil (Rs. 0.00)', 'Not Applicable', 'Not Applicable', 'Firm not in existence'],
      ],
    }));
  };

  return (
    <div className="page-container">
      <PageHeader
        icon={tab === 'bdv' ? <Zap size={22} /> : <FileText size={22} />}
        title="Letters & BDV Reports"
        subtitle="Tracked company letterheads & IS 335 Transformer Oil BDV test certificates with universal company header & footer"
      >
        <button type="button" className="btn btn-primary" onClick={startNew}>
          <Plus size={16} /> {tab === 'bdv' ? 'New BDV Report' : 'New Letter'}
        </button>
      </PageHeader>

      {/* Tabs + Numbering Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className={`btn btn-sm ${tab === 'letter' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setTab('letter'); setEditing(null); }}>
            <FileText size={14} /> Official Letters ({docs.filter(d => d.docType === 'letter').length})
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'bdv' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setTab('bdv'); setEditing(null); }}>
            <Zap size={14} /> BDV Test Reports ({docs.filter(d => d.docType === 'bdv').length})
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          <span style={{ color: 'var(--text-muted)' }}>Next Ref Prefix:</span>
          <input className="form-input" style={{ width: 92, padding: '4px 8px', height: 30, fontSize: 12 }} value={prefix} onChange={e => setPrefix(e.target.value)} />
          <span style={{ color: 'var(--text-muted)' }}>Start #:</span>
          <input type="number" min="1" className="form-input" style={{ width: 64, padding: '4px 8px', height: 30, fontSize: 12 }} value={startNum} onChange={e => setStartNum(Number(e.target.value) || 1)} />
        </div>
      </div>

      {/* Editor Panel */}
      {editing && (
        <div className="card" style={{ padding: 18, marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>{editing.id ? 'Edit' : 'New'} {tab === 'bdv' ? 'BDV Test Report' : 'Official Letter'} — {editing.refNumber}</h3>
            <button type="button" className="icon-btn" onClick={() => setEditing(null)}><X size={16} /></button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
            <div className="form-group">
              <label className="form-label">{tab === 'bdv' ? 'Certificate No.' : 'Ref. No.'}</label>
              <input className="form-input" value={editing.refNumber || ''} onChange={e => setEditing(p => ({ ...p, refNumber: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Date</label>
              <input type="date" className="form-input" value={editing.date || ''} onChange={e => setEditing(p => ({ ...p, date: e.target.value }))} />
            </div>

            {tab === 'letter' ? (
              <>
                <div className="form-group">
                  <label className="form-label">Addressee / To</label>
                  <input className="form-input" value={editing.addressee || ''} onChange={e => setEditing(p => ({ ...p, addressee: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Place</label>
                  <input className="form-input" value={editing.place || ''} onChange={e => setEditing(p => ({ ...p, place: e.target.value }))} />
                </div>
                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                  <label className="form-label">Subject</label>
                  <input className="form-input" value={editing.subject || ''} onChange={e => setEditing(p => ({ ...p, subject: e.target.value }))} />
                </div>
                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                  <label className="form-label">Letter Body (blank line = new paragraph)</label>
                  <textarea className="form-input" rows={6} value={editing.body || ''} onChange={e => setEditing(p => ({ ...p, body: e.target.value }))} placeholder="This is to certify and confirm that..." />
                </div>
                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                    <label className="form-label" style={{ margin: 0 }}>Optional Table (works for any letter — certificates, schedules, summaries)</label>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {(editing.tableHeaders || []).length === 0 ? (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(p => ({ ...p, tableHeaders: ['Column 1', 'Column 2', 'Column 3'], tableRows: [['', '', '']] }))}>+ Insert Blank Table</button>
                      ) : (
                        <>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(p => ({
                            ...p,
                            tableHeaders: [...(p.tableHeaders || []), `Column ${(p.tableHeaders || []).length + 1}`],
                            tableRows: (p.tableRows || []).map(r => [...r, '']),
                          }))}>+ Column</button>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(p => ({
                            ...p,
                            tableRows: [...(p.tableRows || []), (p.tableHeaders || []).map(() => '')],
                          }))}>+ Row</button>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(p => ({ ...p, tableHeaders: [], tableRows: [] }))}>Clear Table</button>
                        </>
                      )}
                      <button type="button" className="btn btn-secondary btn-sm" onClick={addSampleNilTable}>Load Sample</button>
                    </div>
                  </div>
                  {(editing.tableHeaders || []).length > 0 && (
                    <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 8, padding: 8, background: 'var(--bg-secondary)' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 420 }}>
                        <thead>
                          <tr>
                            {editing.tableHeaders.map((hdr, ci) => (
                              <th key={ci} style={{ padding: 3 }}>
                                <div style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                                  <input
                                    className="form-input"
                                    style={{ padding: '4px 6px', height: 28, fontSize: 12, fontWeight: 700 }}
                                    value={hdr}
                                    onChange={(e) => setEditing(p => ({
                                      ...p,
                                      tableHeaders: p.tableHeaders.map((h, i) => i === ci ? e.target.value : h),
                                    }))}
                                  />
                                  {editing.tableHeaders.length > 1 && (
                                    <button type="button" title="Remove column" onClick={() => setEditing(p => ({
                                      ...p,
                                      tableHeaders: p.tableHeaders.filter((_, i) => i !== ci),
                                      tableRows: p.tableRows.map(r => r.filter((_, i) => i !== ci)),
                                    }))} style={{ border: 'none', background: 'transparent', color: '#dc2626', cursor: 'pointer', padding: '0 2px', fontSize: 13 }}>×</button>
                                  )}
                                </div>
                              </th>
                            ))}
                            <th style={{ width: 28 }} />
                          </tr>
                        </thead>
                        <tbody>
                          {(editing.tableRows || []).map((row, ri) => (
                            <tr key={ri}>
                              {editing.tableHeaders.map((_, ci) => (
                                <td key={ci} style={{ padding: 3 }}>
                                  <input
                                    className="form-input"
                                    style={{ padding: '4px 6px', height: 28, fontSize: 12 }}
                                    value={row[ci] ?? ''}
                                    onChange={(e) => setEditing(p => ({
                                      ...p,
                                      tableRows: p.tableRows.map((r, rIdx) => rIdx === ri ? r.map((v, cIdx) => cIdx === ci ? e.target.value : v) : r),
                                    }))}
                                  />
                                </td>
                              ))}
                              <td style={{ textAlign: 'center' }}>
                                <button type="button" title="Delete row" onClick={() => setEditing(p => ({
                                  ...p,
                                  tableRows: p.tableRows.filter((_, rIdx) => rIdx !== ri),
                                }))} style={{ border: 'none', background: 'transparent', color: '#dc2626', cursor: 'pointer', fontSize: 14 }}>×</button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                  <label className="form-label">Notes</label>
                  <textarea className="form-input" rows={3} value={editing.notes || ''} onChange={e => setEditing(p => ({ ...p, notes: e.target.value }))} />
                </div>
              </>
            ) : (
              <>
                <div className="form-group">
                  <label className="form-label">Client</label>
                  <input className="form-input" list="doc-clients" value={editing.clientName || ''} onChange={e => setEditing(p => ({ ...p, clientName: e.target.value }))} />
                  <datalist id="doc-clients">{clients.map(c => <option key={c.id || c.name} value={c.name} />)}</datalist>
                </div>
                <div className="form-group">
                  <label className="form-label">W.O. No.</label>
                  <input className="form-input" list="doc-wos" value={editing.woNumber || ''} onChange={e => setEditing(p => ({ ...p, woNumber: e.target.value }))} />
                  <datalist id="doc-wos">{workOrders.map(w => <option key={w.id || w.woNumber} value={w.woNumber || w.id} />)}</datalist>
                </div>
                <div className="form-group"><label className="form-label">Customer / Plant Name</label><input className="form-input" value={editing.customerName || ''} onChange={e => setEditing(p => ({ ...p, customerName: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Plant Address</label><input className="form-input" value={editing.address || ''} onChange={e => setEditing(p => ({ ...p, address: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Transformer Location</label><input className="form-input" value={editing.transformerLocation || ''} onChange={e => setEditing(p => ({ ...p, transformerLocation: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Transformer Make</label><input className="form-input" value={editing.transformerMake || ''} onChange={e => setEditing(p => ({ ...p, transformerMake: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Capacity (e.g. 8.8 MVA)</label><input className="form-input" value={editing.capacity || ''} onChange={e => setEditing(p => ({ ...p, capacity: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Voltage (e.g. 33kV/660V)</label><input className="form-input" value={editing.voltage || ''} onChange={e => setEditing(p => ({ ...p, voltage: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Serial No.</label><input className="form-input" value={editing.serialNo || ''} onChange={e => setEditing(p => ({ ...p, serialNo: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Year of Mfg</label><input className="form-input" value={editing.mfgYear || ''} onChange={e => setEditing(p => ({ ...p, mfgYear: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Oil Capacity (L)</label><input className="form-input" value={editing.oilCapacity || ''} onChange={e => setEditing(p => ({ ...p, oilCapacity: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Date of BDV Test</label><input type="date" className="form-input" value={editing.testDate || ''} onChange={e => setEditing(p => ({ ...p, testDate: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Next Due Date</label><input type="date" className="form-input" value={editing.nextDueDate || ''} onChange={e => setEditing(p => ({ ...p, nextDueDate: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Test Equipment Make & Range</label><input className="form-input" value={editing.equipMake || ''} onChange={e => setEditing(p => ({ ...p, equipMake: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Calibration Cert. No.</label><input className="form-input" value={editing.calibrationCertNo || ''} onChange={e => setEditing(p => ({ ...p, calibrationCertNo: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Sample 1 (Before BDV)</label><input className="form-input" placeholder="e.g. Before Oil filtration 35 kV Trip." value={editing.sample1Before || ''} onChange={e => setEditing(p => ({ ...p, sample1Before: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Sample 2 (After BDV)</label><input className="form-input" placeholder="e.g. After Oil filtration 100 kV for 1 min withstood." value={editing.sample2After || ''} onChange={e => setEditing(p => ({ ...p, sample2After: e.target.value }))} /></div>
                <div className="form-group" style={{ gridColumn: '1 / -1' }}><label className="form-label">Remarks</label><input className="form-input" value={editing.remarks || ''} onChange={e => setEditing(p => ({ ...p, remarks: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Witnessed By (Company)</label><input className="form-input" value={editing.witnessedByCompany || ''} onChange={e => setEditing(p => ({ ...p, witnessedByCompany: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Witnessed By (Name)</label><input className="form-input" value={editing.witnessedByName || ''} onChange={e => setEditing(p => ({ ...p, witnessedByName: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Verified By (Company)</label><input className="form-input" value={editing.verifiedByCompany || ''} onChange={e => setEditing(p => ({ ...p, verifiedByCompany: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Verified By (Name)</label><input className="form-input" value={editing.verifiedByName || ''} onChange={e => setEditing(p => ({ ...p, verifiedByName: e.target.value }))} /></div>
              </>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
            <button type="button" className="btn btn-secondary" onClick={() => (tab === 'bdv' ? downloadBdvPdf(editing, profile) : downloadLetterPdf(editing, profile))}>
              <Download size={15} /> Preview PDF
            </button>
            <button type="button" className="btn btn-primary" disabled={saving} onClick={handleSave}>
              <Save size={15} /> {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      )}

      {/* List */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="table" style={{ width: '100%', margin: 0 }}>
          <thead>
            <tr>
              <th>{tab === 'bdv' ? 'Certificate No.' : 'Ref. No.'}</th>
              <th>Date</th>
              <th>{tab === 'bdv' ? 'Client / Plant' : 'Addressee / Subject'}</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={4} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                  No {tab === 'bdv' ? 'BDV test reports' : 'official letters'} yet — click <strong>{tab === 'bdv' ? 'New BDV Report' : 'New Letter'}</strong> to create one.
                </td>
              </tr>
            ) : filtered.map((item) => (
              <tr key={item.id}>
                <td><span className="invoice-badge">{item.refNumber}</span></td>
                <td>{item.date ? new Date(item.date).toLocaleDateString('en-IN') : '—'}</td>
                <td>
                  <strong>{tab === 'bdv' ? (item.customerName || item.clientName || '—') : (item.subject || item.addressee || '—')}</strong>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {tab === 'bdv' ? [item.woNumber, item.capacity, item.transformerLocation].filter(Boolean).join(' · ') : (item.addressee || '')}
                  </div>
                </td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <button type="button" className="icon-btn" title="Download PDF" onClick={() => (tab === 'bdv' ? downloadBdvPdf(item, profile) : downloadLetterPdf(item, profile))}><Download size={14} /></button>
                  <button type="button" className="icon-btn" title="Edit" onClick={() => setEditing({ ...item })}><Edit3 size={14} /></button>
                  <button type="button" className="icon-btn icon-btn-red" title="Delete" onClick={() => handleDelete(item)}><Trash2 size={14} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
