const file = $('Fingerprint File (SHA-256)').first();
const original = $('Check File Is A Real PDF').first();
const s = {};
for (const it of $('Load AP Settings').all()) { const r = it.json || {}; if (r.key) s[String(r.key).trim()] = r.value; }
const num = (k, d) => { const v = parseFloat(s[k]); return Number.isFinite(v) ? v : d; };
const mail = (k) => String(s[k] || '').trim().toLowerCase();
const settings = {
  approver_email: mail('approver_email'),
  cfo_email: mail('cfo_email') || mail('approver_email'),
  finance_email: mail('finance_email'),
  auto_approve_limit: num('auto_approve_limit', 1000),
  dual_approval_limit: num('dual_approval_limit', 10000),
  po_required_above: num('po_required_above', 2500),
  po_tolerance_pct: num('po_tolerance_pct', 2),
  base_currency: String(s.base_currency || 'EUR').trim().toUpperCase(),
  approval_timeout_hours: num('approval_timeout_hours', 48)
};
if (!settings.finance_email || !settings.approver_email) throw new Error('ap_settings must contain finance_email and approver_email');
if (!original.binary || !original.binary.data) throw new Error('The PDF was lost between steps');
const j = file.json || {};
const hash = String(j.file_hash || '');
if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error('File fingerprint is missing');
const senderEmail = String(j.sender_email || '').trim().toLowerCase().replace(/[^a-z0-9@._+\-]/g, '');
const clean = (v, n) => String(v || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, n);
return [{
  json: {
    ref: 'AP-' + $now.toFormat('yyyyMMdd') + '-' + hash.slice(0, 8).toUpperCase(),
    file_hash: hash,
    source: clean(j.source || 'unknown', 20),
    message_id: clean(j.message_id, 120),
    sender_email: senderEmail,
    sender_domain: senderEmail.includes('@') ? senderEmail.split('@').pop() : '',
    sender_name: clean(j.sender_name, 120),
    sender_auth: clean(j.sender_auth || 'unknown', 20),
    email_subject: clean(j.subject, 200),
    file_name: clean(j.file_name || original.binary.data.fileName || 'invoice.pdf', 150),
    received_at: clean(j.received_at || $now.toISO(), 40),
    file_bytes: Number(j.file_bytes) || 0,
    settings
  },
  binary: original.binary
}];
