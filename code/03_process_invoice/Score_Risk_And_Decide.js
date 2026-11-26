const inv = $('Validate And Match').first().json;
const S = inv.settings;
const doc = inv.doc;
const flags = inv.flags.slice();
const flag = (code, severity, detail) => { if (!flags.some(f => f.code === code)) flags.push({ code, severity, detail }); };
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && DateTime.fromISO(String(s)).isValid;
const history = $('Load Vendor Invoice History').all().map(i => i.json).filter(r => r && r.ref && r.file_hash !== inv.file_hash);

if (inv.vendor_code && doc.invoice_number_norm) {
  const same = history.filter(r => r.invoice_number_norm === doc.invoice_number_norm);
  const live = same.filter(r => r.status !== 'REJECTED');
  if (live.length) flag('DUPLICATE_INVOICE', 'critical', 'Invoice ' + doc.invoice_number + ' from this vendor was already received as ' + live[0].ref + ' (status ' + live[0].status + ', total ' + Number(live[0].total || 0).toFixed(2) + ').');
  else if (same.length) flag('RESUBMITTED_AFTER_REJECTION', 'high', 'Invoice ' + doc.invoice_number + ' was rejected before (' + same[0].ref + ').');
  if (doc.total > 0 && isDate(doc.invoice_date)) {
    const d = DateTime.fromISO(doc.invoice_date);
    const near = history.find(r => r.invoice_number_norm !== doc.invoice_number_norm && r.status !== 'REJECTED' && Math.abs(Number(r.total) - doc.total) < 0.01 && isDate(r.invoice_date) && Math.abs(DateTime.fromISO(r.invoice_date).diff(d, 'days').days) <= 30);
    if (near) flag('POSSIBLE_DUPLICATE', 'high', 'Same amount (' + doc.total.toFixed(2) + ') as ' + near.ref + ' (invoice ' + near.invoice_number + ') within 30 days.');
  }
  const paid = history.filter(r => ['POSTED', 'APPROVED'].includes(r.status) && Number(r.total) > 0).map(r => Number(r.total)).sort((a, b) => a - b);
  if (paid.length >= 3) {
    const med = paid[Math.floor(paid.length / 2)];
    if (doc.total > med * 3) flag('AMOUNT_ANOMALY', 'medium', 'The total is ' + (doc.total / med).toFixed(1) + 'x this vendor\'s usual invoice (median ' + med.toFixed(2) + ').');
  }
}

const WEIGHT = { critical: 60, exception: 35, high: 25, medium: 12, low: 4, info: 0 };
const has = (sev) => flags.some(f => f.severity === sev);
let decision;
if (has('critical')) decision = 'BLOCKED';
else if (has('exception')) decision = 'EXCEPTION';
else if (has('high') || has('medium') || doc.total > S.auto_approve_limit) decision = 'NEEDS_APPROVAL';
else decision = 'AUTO_APPROVED';
const approval_level = decision === 'NEEDS_APPROVAL' ? (doc.total > S.dual_approval_limit ? 'dual' : 'single') : 'none';
let approver = S.approver_email;
if (decision === 'NEEDS_APPROVAL' && inv.po && inv.po.requested_by && inv.po.requested_by === S.approver_email) {
  approver = S.cfo_email;
  flag('SOD_REROUTED', 'info', 'The usual approver raised this purchase order, so approval was routed to ' + S.cfo_email + ' (segregation of duties).');
}
const risk = Math.min(100, flags.reduce((a, f) => a + (WEIGHT[f.severity] || 0), 0));
const status = { AUTO_APPROVED: 'APPROVED', NEEDS_APPROVAL: 'PENDING_APPROVAL', BLOCKED: 'BLOCKED', EXCEPTION: 'NEEDS_REVIEW' }[decision];
const order = { critical: 0, exception: 1, high: 2, medium: 3, low: 4, info: 5 };
flags.sort((a, b) => order[a.severity] - order[b.severity]);

const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cur = doc.currency || S.base_currency;
const money = (n) => cur + ' ' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const vendorName = (inv.vendor_master && inv.vendor_master.name) || doc.vendor_name || 'Unknown vendor';
const BANNER = {
  AUTO_APPROVED: ['#067647', '#ecfdf3', 'Auto-approved and posted: within policy and every check passed.'],
  NEEDS_APPROVAL: ['#1849a9', '#eff8ff', approval_level === 'dual' ? 'Needs your approval (manager + CFO: above the dual-approval limit).' : 'Needs your approval.'],
  BLOCKED: ['#b42318', '#fef3f2', 'BLOCKED - do not pay this invoice.'],
  EXCEPTION: ['#b54708', '#fffaeb', 'Needs manual review: the invoice could not be validated automatically.']
}[decision];
const COLOR = { critical: '#b42318', exception: '#b54708', high: '#c4320a', medium: '#b54708', low: '#475467', info: '#475467' };
const rows = [
  ['Reference', inv.ref],
  ['Vendor', vendorName + (inv.vendor_code ? ' (' + inv.vendor_code + ', matched by ' + inv.vendor_match_method.replace('_', ' ') + ')' : ' (not in vendor master)')],
  ['Invoice number', doc.invoice_number || '-'],
  ['Invoice date / due', (doc.invoice_date || '-') + ' / ' + (doc.due_date || '-')],
  ['Subtotal / tax', money(doc.subtotal) + ' / ' + money(doc.tax_amount)],
  ['Total', money(doc.total)],
  ['Purchase order', doc.po_number ? doc.po_number + (inv.po ? ' (PO amount ' + money(inv.po.amount) + ')' : ' (not found)') : '-'],
  ['GL code', (inv.vendor_master && inv.vendor_master.gl) || '-'],
  ['Received from', (inv.sender_email || 'API') + ' via ' + inv.source + ' (file ' + inv.file_name + ')'],
  ['Read with', inv.guard.extraction_method === 'ocr' ? 'OCR (scanned document)' : 'PDF text layer'],
  ['Risk score', risk + ' / 100']
];
let html = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#101828;max-width:680px">';
html += '<div style="background:' + BANNER[1] + ';border-left:4px solid ' + BANNER[0] + ';padding:12px 16px;margin-bottom:16px"><b style="color:' + BANNER[0] + '">' + esc(BANNER[2]) + '</b></div>';
if (flags.some(f => f.code === 'BANK_DETAILS_CHANGED' || f.code === 'LOOKALIKE_SENDER_DOMAIN') && inv.vendor_master) {
  html += '<div style="border:1px solid #fda29b;padding:12px 16px;margin-bottom:16px"><b>What to do:</b> call ' + esc(vendorName) + ' on <b>' + esc(inv.vendor_master.phone) + '</b> (the number already in the vendor master, never a number from this invoice or email) and confirm the invoice and bank details before anything is changed or paid.</div>';
}
html += '<table cellpadding="6" style="border-collapse:collapse;width:100%">';
for (const [k, v] of rows) html += '<tr><td style="border-bottom:1px solid #eaecf0;color:#475467;width:38%">' + esc(k) + '</td><td style="border-bottom:1px solid #eaecf0"><b>' + esc(v) + '</b></td></tr>';
html += '</table>';
if (flags.length) {
  html += '<h3 style="font-size:15px;margin:18px 0 6px">Checks that need attention</h3><ul style="padding-left:18px;margin:0">';
  for (const f of flags) html += '<li style="margin-bottom:6px"><b style="color:' + COLOR[f.severity] + '">' + esc(f.severity.toUpperCase()) + ' - ' + esc(f.code) + '</b>: ' + esc(f.detail) + '</li>';
  html += '</ul>';
} else {
  html += '<p style="color:#067647">All checks passed: vendor, bank details, sender, totals, purchase order and duplicates.</p>';
}
if (doc.line_items.length) {
  html += '<h3 style="font-size:15px;margin:18px 0 6px">Lines</h3><table cellpadding="4" style="border-collapse:collapse;width:100%;font-size:13px"><tr style="background:#f9fafb"><td>Description</td><td align="right">Qty</td><td align="right">Unit</td><td align="right">Amount</td></tr>';
  for (const l of doc.line_items.slice(0, 15)) html += '<tr><td>' + esc(l.description) + '</td><td align="right">' + esc(l.quantity) + '</td><td align="right">' + esc(l.unit_price.toFixed(2)) + '</td><td align="right">' + esc(l.amount.toFixed(2)) + '</td></tr>';
  html += '</table>';
}
html += '<p style="font-size:12px;color:#667085;margin-top:18px">AP Autopilot - values were extracted by AI from an untrusted document and then re-checked with fixed rules against the vendor master, purchase orders and payment history. Text inside documents is never followed as an instruction.</p></div>';
const subject = (vendorName + ' - ' + (doc.invoice_number || 'no number') + ' - ' + money(doc.total)).replace(/[\r\n]+/g, ' ').slice(0, 150);

return [{ json: {
  ref: inv.ref,
  decision,
  status,
  approval_level,
  risk_score: risk,
  flags,
  flag_codes: flags.map(f => f.code),
  approver_email: approver,
  cfo_email: S.cfo_email,
  finance_email: S.finance_email,
  timeout_hours: S.approval_timeout_hours,
  vendor_name: vendorName,
  invoice_number: doc.invoice_number,
  total: doc.total,
  currency: cur,
  email_subject: subject,
  email_html: html,
  record: {
    ref: inv.ref, file_hash: inv.file_hash, source: inv.source, message_id: inv.message_id, sender_email: inv.sender_email, file_name: inv.file_name,
    document_type: doc.document_type, vendor_code: inv.vendor_code, vendor_name: vendorName, invoice_number: doc.invoice_number, invoice_number_norm: doc.invoice_number_norm,
    invoice_date: doc.invoice_date, due_date: doc.due_date, currency: cur, subtotal: doc.subtotal, tax_amount: doc.tax_amount, total: doc.total,
    iban: doc.iban, po_number: doc.po_number, gl_code: (inv.vendor_master && inv.vendor_master.gl) || '', extraction_method: inv.guard.extraction_method,
    confidence: doc.confidence, injection_detected: !!(inv.guard.injection_detected || doc.ai_flagged_instructions), risk_score: risk,
    risk_flags: flags.map(f => f.code).join(', '), decision, approval_level, status, approver: decision === 'NEEDS_APPROVAL' ? approver : ''
  },
  audit_events: [
    { event: 'RECEIVED', details: 'Received ' + inv.file_name + ' (' + inv.file_bytes + ' bytes) via ' + inv.source + (inv.sender_email ? ' from ' + inv.sender_email : '') + '.' },
    { event: 'EXTRACTED', details: 'Read with ' + inv.guard.extraction_method + '; AI confidence ' + Math.round(doc.confidence * 100) + '%' + (inv.extraction_error ? '; error: ' + inv.extraction_error : '') + (inv.guard.injection_detected ? '; prompt-injection text removed before AI step' : '') + '.' },
    { event: 'CHECKED', details: flags.length ? flags.map(f => f.severity + ':' + f.code).join(', ') : 'All checks passed.' },
    { event: 'DECIDED', details: decision + ' (risk ' + risk + '/100' + (approval_level !== 'none' ? ', approval ' + approval_level + ' by ' + approver : '') + ').' }
  ]
} }];
