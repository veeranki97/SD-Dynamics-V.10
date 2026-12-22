import { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { getCountryConfig, isValidIndianGSTIN, getStateCode, getStatesForCountry, validateTaxId, detectCountryFromBrowser, getCountriesForRegion, PAPER_SIZES } from '../utils';
import { getRegionMode } from '../store';
import { toast } from './Toast';

/** Site line: "Name" or "Name | GSTIN" or "Name | GSTIN | address" */
function parseSiteLine(line) {
  const raw = String(line || '').trim();
  if (!raw) return null;
  if (raw.includes('|')) {
    const parts = raw.split('|').map(p => p.trim()).filter(Boolean);
    return {
      name: parts[0] || '',
      gstin: (parts[1] || '').toUpperCase(),
      address: parts[2] || '',
    };
  }
  return { name: raw, gstin: '', address: '' };
}
function formatSiteLine(s) {
  if (s == null || s === '') return '';
  if (typeof s === 'string') return s;
  const bits = [s.name || s.site || ''];
  if (s.gstin) bits.push(String(s.gstin).toUpperCase());
  if (s.address) bits.push(s.address);
  return bits.join(' | ');
}
function normalizeSites(arr) {
  if (!Array.isArray(arr)) return [{ name: 'Main Site', gstin: '', address: '' }];
  return arr.map(s => (typeof s === 'string' ? parseSiteLine(s) : {
    name: String(s?.name || s?.site || '').trim(),
    gstin: String(s?.gstin || '').trim().toUpperCase(),
    address: String(s?.address || '').trim(),
  })).filter(s => s && s.name);
}

export default function ClientModal({ lockedFields = false, show, onClose, onSave, client, isEditing, defaultCountry, existingClients = [] }) {
  // Country defaults: explicit prop (active business profile) → browser locale → 'India'.
  const fallbackCountry = defaultCountry || detectCountryFromBrowser();
  const emptyForm = {
    name: '', parentGroup: '', address: '', city: '', pin: '', state: '', gstin: '', email: '', phone: '', sites: [{ name: 'Main Site', gstin: '', address: '' }], site: 'Main Site', serviceType: '', creditLimit: '', paymentTerms: 'Net 30', tdsSection: '194C', pan: '', msme: '',
    country: fallbackCountry, isSEZ: false,
    preferredPaperSize: '',
    preferredCurrency: '',
    autoPrint: false,
  };
  const [form, setForm] = useState({ ...emptyForm });
  const [taxIdWarning, setTaxIdWarning] = useState('');

  useEffect(() => {
    if (show && client) {
      setForm({
        name: client.name || '', parentGroup: client.parentGroup || '', address: client.address || '', city: client.city || '',
        pin: client.pin || '', state: client.state || '', gstin: client.gstin || '', sites: normalizeSites(client.sites || (client.site ? [client.site] : ['Main Site'])), site: client.site || (normalizeSites(client.sites || [])[0]?.name) || 'Main Site', serviceType: client.serviceType || '', creditLimit: client.creditLimit || '', paymentTerms: client.paymentTerms || 'Net 30', tdsSection: client.tdsSection || '194C', pan: client.pan || '', msme: client.msme || '',
        email: client.email || '', phone: client.phone || '', country: client.country || fallbackCountry,
        isSEZ: !!client.isSEZ,
        preferredPaperSize: client.preferredPaperSize || '',
        preferredCurrency: client.preferredCurrency || '',
        autoPrint: !!client.autoPrint,
      });
      setTaxIdWarning('');
    } else if (show) {
      setForm({ ...emptyForm, country: fallbackCountry });
      setTaxIdWarning('');
    }
  }, [show, client]);

  if (!show) return null;

  const cc = getCountryConfig(form.country);
  const stateOptions = getStatesForCountry(form.country);

  const normalizedFormGstin = String(form.gstin || '').trim().toUpperCase();
  const duplicateGstinClient = normalizedFormGstin
    ? (existingClients || []).find((c) => {
        if (!c) return false;
        if (isEditing && client?.id && String(c.id || '') === String(client.id)) return false;
        if (c.isVendor || c.type === 'vendor' || c.partyType === 'vendor') return false;
        return String(c.gstin || '').trim().toUpperCase() === normalizedFormGstin;
      })
    : null;

  const handleTaxIdBlur = () => {
    const result = validateTaxId(form.country, form.gstin);
    setTaxIdWarning(result.ok ? '' : result.message);
  };

  const handleSave = () => {
    if (!form.name.trim()) return;
    const payload = { ...form, sites: normalizeSites(form.sites) };
    payload.site = payload.sites[0]?.name || payload.site || 'Main Site';
    if (lockedFields && client) {
      // Guardian: identity fields cannot change when invoices exist
      payload.name = client.name != null && client.name !== '' ? client.name : payload.name;
      payload.gstin = client.gstin != null && client.gstin !== '' ? client.gstin : payload.gstin;
      payload.state = client.state != null && client.state !== '' ? client.state : payload.state;
    }
    const cleanGstin = String(payload.gstin || '').trim().toUpperCase();
    if (cleanGstin) {
      payload.gstin = cleanGstin;
      const dup = (existingClients || []).find((c) => {
        if (!c) return false;
        if (isEditing && client?.id && String(c.id || '') === String(client.id)) return false;
        if (c.isVendor || c.type === 'vendor' || c.partyType === 'vendor') return false;
        return String(c.gstin || '').trim().toUpperCase() === cleanGstin;
      });
      if (dup) {
        toast(`Client with GSTIN ${cleanGstin} already exists (${dup.name || 'existing client'}). Duplicate GSTIN is not allowed.`, 'error', 5500);
        return;
      }
    }
    if ((payload.country === 'India' || !payload.country) && payload.gstin && String(payload.gstin).trim()) {
      const v = isValidIndianGSTIN(payload.gstin);
      if (!v.valid) {
        toast(v.message || 'Invalid GSTIN', 'error', 4500);
        return;
      }
      const codeFromGstin = String(payload.gstin).trim().toUpperCase().slice(0, 2);
      const codeFromState = getStateCode(payload.state);
      if (codeFromState && codeFromGstin && String(codeFromState).padStart(2, '0') !== String(codeFromGstin).padStart(2, '0')) {
        toast(`GSTIN state code ${codeFromGstin} does not match state "${payload.state}" (expected ${codeFromState}).`, 'error', 5500);
        return;
      }
    }
    onSave(payload);
  };


  const cell = { marginBottom: 0 };
  const grid3 = { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.65rem', marginBottom: '0.65rem' };
  const grid4 = { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.65rem', marginBottom: '0.65rem' };
  const grid2 = { display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '0.65rem', marginBottom: '0.65rem' };
  const full = { marginBottom: '0.65rem' };

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '900px', width: '96vw' }}>
        <div className="flex justify-between items-center mb-4">
          <h3 className="section-title" style={{ margin: 0 }}>{isEditing ? 'Edit Client' : 'Add New Client'}</h3>
          <button type="button" className="icon-btn" onClick={onClose} title="Close"><X size={18} /></button>
        </div>
        {lockedFields && (
          <p className="identity-lock-banner" style={{ fontSize: '0.8rem', color: '#b45309', background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 8, padding: '0.5rem 0.75rem', margin: '0 0 0.75rem' }}>
            Name, GSTIN and State are locked — this client has invoices. Phone, email and notes can still be updated.
          </p>
        )}

        {/* Row 1: Name + Sites (one per line; optional GSTIN after | ) side-by-side */}
        <div style={grid2}>
          <div className="form-group" style={cell}>
            <label className="form-label">Client / Business Name *</label>
            <input type="text" className="form-input" value={form.name} readOnly={!!lockedFields} disabled={!!lockedFields}
              onChange={e => setForm(prev => ({ ...prev, name: e.target.value }))} placeholder="e.g. Adani Power Ltd — AP" />
            <div style={{ marginTop: '0.5rem' }}>
              <label className="form-label" style={{ fontSize: '0.75rem' }}>Parent Group (optional — roll up multiple state GSTINs)</label>
              <input type="text" className="form-input" value={form.parentGroup || ''}
                onChange={e => setForm(prev => ({ ...prev, parentGroup: e.target.value }))} placeholder="e.g. Adani Group" />
            </div>
          </div>
          <div className="form-group" style={cell}>
            <label className="form-label">Sites (one per line; optional GSTIN after | )</label>
            <textarea className="form-input" rows={3}
              value={(form.sites || []).map(formatSiteLine).join('\n')}
              onChange={e => {
                const sites = e.target.value.split('\n').map(parseSiteLine).filter(Boolean);
                setForm(prev => ({
                  ...prev,
                  sites,
                  site: (sites[0] && sites[0].name) || prev.site,
                }));
              }}
              placeholder={"Main Site\nChirala Yard | 36XXXXX...GSTIN\nSite B | 37XXXX | Site address"} />
          </div>
        </div>

        {/* Row 2: Address full */}
        <div className="form-group" style={full}>
          <label className="form-label">Address</label>
          <input type="text" className="form-input" value={form.address}
            onChange={e => setForm(prev => ({ ...prev, address: e.target.value }))}
            placeholder="Street address, locality" />
        </div>

        {/* Row 3: Country | City | PIN | State */}
        <div style={grid4}>
          <div className="form-group" style={cell}>
            <label className="form-label">Country</label>
            <select className="form-input" value={form.country}
              onChange={e => setForm(prev => ({ ...prev, country: e.target.value, state: '' }))}>
              {(() => {
                const visible = getCountriesForRegion(getRegionMode());
                const out = [];
                if (form.country && !visible.some(c => c.name === form.country)) {
                  out.push(<option key={form.country} value={form.country}>{form.country}</option>);
                }
                return out.concat(visible.map(c => <option key={c.code} value={c.name}>{c.name}</option>));
              })()}
            </select>
          </div>
          <div className="form-group" style={cell}>
            <label className="form-label">City</label>
            <input type="text" className="form-input" value={form.city}
              onChange={e => setForm(prev => ({ ...prev, city: e.target.value }))} placeholder="e.g. Mumbai" />
          </div>
          <div className="form-group" style={cell}>
            <label className="form-label">{cc.postalLabel}</label>
            <input type="text" className="form-input" value={form.pin}
              onChange={e => setForm(prev => ({ ...prev, pin: e.target.value }))} placeholder={cc.postalLabel} />
          </div>
          <div className="form-group" style={cell}>
            <label className="form-label">{cc.stateLabel}</label>
            {stateOptions.length > 0 ? (
              <select className="form-input" value={form.state} disabled={!!lockedFields}
                onChange={e => setForm(prev => ({ ...prev, state: e.target.value }))}>
                <option value="">Select {cc.stateLabel}</option>
                {stateOptions.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            ) : (
              <input type="text" className="form-input" value={form.state}
                onChange={e => setForm(prev => ({ ...prev, state: e.target.value }))} placeholder={cc.stateLabel} />
            )}
          </div>
        </div>

        {/* Row 4: GSTIN | Credit Limit | Phone */}
        <div style={grid3}>
          <div className="form-group" style={cell}>
            <label className="form-label">{cc.taxIdLabel}</label>
            <input type="text" className="form-input"
              style={duplicateGstinClient ? { borderColor: '#dc2626' } : (taxIdWarning ? { borderColor: '#f59e0b' } : undefined)}
              value={form.gstin} disabled={!!lockedFields} readOnly={!!lockedFields}
              onChange={e => {
                const g = e.target.value.toUpperCase();
                const code = g.replace(/[^0-9A-Z]/g, '').slice(0, 2);
                const STATE_BY_GST = {
                  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
                  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
                  '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
                  '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
                  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
                  '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa', '32': 'Kerala', '33': 'Tamil Nadu',
                  '34': 'Puducherry', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh'
                };
                const st = STATE_BY_GST[code];
                setForm(prev => ({ ...prev, gstin: g, ...(st ? { state: st } : {}) }));
                if (taxIdWarning) setTaxIdWarning('');
              }}
              onBlur={handleTaxIdBlur}
              placeholder={cc.taxIdPlaceholder} maxLength={20} />
            {duplicateGstinClient && (
              <small style={{ color: '#dc2626', fontSize: '0.72rem', fontWeight: 600, display: 'block', marginTop: '0.2rem' }}>
                ⛔ Client already exists with this GSTIN: {duplicateGstinClient.name}
              </small>
            )}
            {!duplicateGstinClient && taxIdWarning && <small style={{ color: '#d97706', fontSize: '0.7rem', display: 'block', marginTop: '0.2rem' }}>⚠ {taxIdWarning}</small>}
          </div>
          <div className="form-group" style={cell}>
            <label className="form-label">Credit Limit (₹)</label>
            <input type="number" className="form-input" value={form.creditLimit || ''}
              onChange={e => setForm(prev => ({ ...prev, creditLimit: e.target.value }))}
              placeholder="Optional" min="0" step="1" />
          </div>
          <div className="form-group" style={cell}>
            <label className="form-label">PAN (optional)</label>
            <input type="text" className="form-input" value={form.pan || ''} maxLength={10}
              onChange={e => setForm(prev => ({ ...prev, pan: e.target.value.toUpperCase() }))}
              placeholder="ABCDE1234F" />
          </div>
          <div className="form-group" style={cell}>
            <label className="form-label">MSME / Udyam (optional)</label>
            <input type="text" className="form-input" value={form.msme || ''}
              onChange={e => setForm(prev => ({ ...prev, msme: e.target.value }))}
              placeholder="UDYAM-XX-00-0000000" />
          </div>
          <div className="form-group" style={cell}>
            <label className="form-label">Phone</label>
            <input type="tel" className="form-input" value={form.phone}
              onChange={e => setForm(prev => ({ ...prev, phone: e.target.value }))}
              placeholder="+91 98765 43210" />
          </div>
        </div>

        {/* Row 5: Payment Terms | TDS | Service Type — same line under GST */}
        <div style={grid3}>
          <div className="form-group" style={cell}>
            <label className="form-label">Payment Terms</label>
            <select className="form-input" value={form.paymentTerms || 'Net 30'}
              onChange={e => setForm(prev => ({ ...prev, paymentTerms: e.target.value }))}>
              <option>Net 15</option><option>Net 30</option><option>Net 45</option>
              <option>50% Advance / 50% on Delivery</option><option>Due on Receipt</option>
            </select>
          </div>
          <div className="form-group" style={cell}>
            <label className="form-label">TDS Section</label>
            <select className="form-input" value={form.tdsSection || '194C'}
              onChange={e => setForm(prev => ({ ...prev, tdsSection: e.target.value }))}>
              <option value="194C">194C (~1-2%)</option>
              <option value="194J">194J (10%)</option>
              <option value="194H">194H (5%)</option>
              <option value="none">None</option>
            </select>
          </div>
          <div className="form-group" style={cell}>
            <label className="form-label">Service Type</label>
            <input type="text" className="form-input" value={form.serviceType || ''} list="service-type-list"
              onChange={e => setForm(prev => ({ ...prev, serviceType: e.target.value }))}
              placeholder="e.g. Manpower / Housekeeping / AMC" />
            <datalist id="service-type-list">
              <option value="Manpower" /><option value="Housekeeping" /><option value="Security" />
              <option value="AMC" /><option value="Consulting" /><option value="Transport" />
            </datalist>
          </div>
        </div>

        {/* Row 6: Email full */}
        <div className="form-group" style={full}>
          <label className="form-label">Email</label>
          <input type="email" className="form-input" value={form.email}
            onChange={e => setForm(prev => ({ ...prev, email: e.target.value }))}
            placeholder="client@example.com" />
        </div>

        {form.country === 'India' && (
          <div className="form-group" style={full}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={!!form.isSEZ}
                onChange={e => setForm(prev => ({ ...prev, isSEZ: e.target.checked }))}
                style={{ width: 16, height: 16, accentColor: 'var(--primary)' }} />
              <span><strong>SEZ unit / Developer</strong> — supplies will be charged IGST regardless of state (Section 16, IGST Act).</span>
            </label>
          </div>
        )}

        {/* Per-client print preferences */}
        <div className="form-group" style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--border)', marginTop: '0.5rem' }}>
          <label className="form-label" style={{ marginBottom: 6 }}>Print preferences (optional)</label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: 3 }}>Preferred paper size</label>
              <select className="form-input" style={{ fontSize: '0.8rem', padding: '0.35rem' }}
                value={form.preferredPaperSize}
                onChange={e => setForm(prev => ({ ...prev, preferredPaperSize: e.target.value }))}>
                <option value="">Use app default</option>
                {Object.entries(PAPER_SIZES).map(([key, ps]) => (
                  <option key={key} value={key}>{ps.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: 3 }}>Preferred currency</label>
              <select className="form-input" style={{ fontSize: '0.8rem', padding: '0.35rem' }}
                value={form.preferredCurrency}
                onChange={e => setForm(prev => ({ ...prev, preferredCurrency: e.target.value }))}>
                <option value="">Use invoice default</option>
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="AED">AED (د.إ)</option>
                <option value="SGD">SGD (S$)</option>
                <option value="AUD">AUD (A$)</option>
              </select>
            </div>
            <label style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', cursor: 'pointer', marginTop: '0.2rem' }}>
              <input type="checkbox" checked={!!form.autoPrint}
                onChange={e => setForm(prev => ({ ...prev, autoPrint: e.target.checked }))}
                style={{ width: 15, height: 15, accentColor: 'var(--primary)' }} />
              <span><strong>Auto-print on save for this client</strong> — overrides global setting</span>
            </label>
          </div>
        </div>

        <div className="flex gap-2 justify-end mt-4">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={!!duplicateGstinClient}>{isEditing ? 'Update Client' : 'Save Client'}</button>
        </div>
      </div>
    </div>
  );
}
