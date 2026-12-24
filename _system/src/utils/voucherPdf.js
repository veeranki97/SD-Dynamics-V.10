// Real-vector jsPDF printable accounting voucher (Journal, Contra, Payment, Receipt).
import { jsPDF } from 'jspdf';
import { numberToWords } from '../utils';

const inrNum = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const safe = (v) => String(v ?? '').replace(/[^\x20-\x7E\n\r]/g, (ch) => (ch === '₹' ? 'Rs. ' : ch === '—' ? '-' : ch === '·' ? '|' : ' '));

export function downloadVoucherPdf({ voucher = {}, profile = {} }) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = 210;
  const M = 14;
  const inner = W - M * 2;
  const lines = Array.isArray(voucher.lines) ? voucher.lines : (Array.isArray(voucher.entries) ? voucher.entries : []);
  const typeLabel = String(voucher.type || voucher.sourceType || 'journal').toUpperCase().replace(/_/g, ' ');
  const company = safe(profile.businessName || 'SD Dynamics');
  const gstin = safe(profile.gstin || '');
  const addr = safe([profile.address, profile.city, profile.state, profile.pincode].filter(Boolean).join(', '));

  // Header bar
  doc.setFillColor(30, 64, 175);
  doc.rect(M, M, inner, 20, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(company, M + 5, M + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  if (gstin || addr) doc.text(safe([gstin ? `GSTIN: ${gstin}` : '', addr].filter(Boolean).join('  |  ')), M + 5, M + 15);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`${typeLabel} VOUCHER`, W - M - 5, M + 11, { align: 'right' });

  // Meta box
  doc.setTextColor(15, 23, 42);
  let y = M + 26;
  doc.setDrawColor(203, 213, 225);
  doc.rect(M, y, inner, 16);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(`Voucher No: ${safe(voucher.id || voucher.sourceId || '-')}`, M + 4, y + 6);
  doc.text(`Date: ${safe(String(voucher.date || '').slice(0, 10) || '-')}`, W - M - 4, y + 6, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  const party = safe(voucher.party || '');
  const ref = safe(voucher.sourceType || '');
  doc.text(`Type: ${ref || typeLabel}${party ? `   |   Party: ${party}` : ''}`, M + 4, y + 12);

  // Entries table
  y += 22;
  const colAcc = M;
  const colDr = M + inner - 62;
  const colCr = M + inner - 31;
  doc.setFillColor(241, 245, 249);
  doc.rect(M, y, inner, 8, 'F');
  doc.rect(M, y, inner, 8);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Account / Particulars', colAcc + 3, y + 5.5);
  doc.text('Debit (Rs.)', colDr + 28, y + 5.5, { align: 'right' });
  doc.text('Credit (Rs.)', colCr + 28, y + 5.5, { align: 'right' });
  y += 8;

  doc.setFont('helvetica', 'normal');
  let totDr = 0;
  let totCr = 0;
  lines.forEach((l) => {
    const dr = Number(l.debit) || 0;
    const cr = Number(l.credit) || 0;
    totDr += dr;
    totCr += cr;
    const accText = safe(l.account || l.accountId || '-') + (l.party ? ` (${safe(l.party)})` : '');
    const wrapped = doc.splitTextToSize(accText, inner - 70);
    const rowH = Math.max(8, wrapped.length * 4.5 + 3);
    if (y + rowH > 260) {
      doc.addPage();
      y = M;
    }
    doc.rect(M, y, inner, rowH);
    doc.line(colDr, y, colDr, y + rowH);
    doc.line(colCr, y, colCr, y + rowH);
    doc.text(wrapped, colAcc + 3, y + 5);
    if (dr > 0) doc.text(inrNum(dr), colDr + 28, y + 5, { align: 'right' });
    if (cr > 0) doc.text(inrNum(cr), colCr + 28, y + 5, { align: 'right' });
    y += rowH;
  });

  // Totals row
  doc.setFillColor(248, 250, 252);
  doc.rect(M, y, inner, 9, 'FD');
  doc.line(colDr, y, colDr, y + 9);
  doc.line(colCr, y, colCr, y + 9);
  doc.setFont('helvetica', 'bold');
  doc.text('Total', colAcc + 3, y + 6);
  doc.text(inrNum(totDr), colDr + 28, y + 6, { align: 'right' });
  doc.text(inrNum(totCr), colCr + 28, y + 6, { align: 'right' });
  y += 14;

  // Amount in words + narration
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('Amount in words:', M, y);
  doc.setFont('helvetica', 'normal');
  const words = safe(numberToWords(Math.round(totDr || totCr || 0)));
  doc.text(doc.splitTextToSize(words, inner - 32), M + 32, y);
  y += 10;

  doc.setFont('helvetica', 'bold');
  doc.text('Narration:', M, y);
  doc.setFont('helvetica', 'normal');
  const narrLines = doc.splitTextToSize(safe(voucher.narration || '-'), inner - 22);
  doc.text(narrLines, M + 22, y);
  y += Math.max(12, narrLines.length * 4.5 + 8);

  // Signature block (CA audit ready)
  y = Math.max(y + 10, 220);
  doc.line(M, y, M + 48, y);
  doc.line(M + 62, y, M + 110, y);
  doc.line(W - M - 48, y, W - M, y);
  doc.setFontSize(8.5);
  doc.text('Prepared By', M + 24, y + 5, { align: 'center' });
  doc.text('Verified / Checked By', M + 86, y + 5, { align: 'center' });
  doc.text('Authorised Signatory', W - M - 24, y + 5, { align: 'center' });

  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text('Computer-generated Accounting Voucher · SD Dynamics v2.5.15 · Subject to local jurisdiction', W / 2, 287, { align: 'center' });

  const fileSafe = String(voucher.id || voucher.sourceId || 'voucher').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Voucher_${fileSafe}.pdf`);
}
