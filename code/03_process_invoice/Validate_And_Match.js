const env = $('Build Envelope').first().json;
const S = env.settings;
const guard = $('Guard Against Prompt Injection').first().json;
const exItem = $('Extract Invoice Fields').first().json || {};
const ex = exItem.output && typeof exItem.output === 'object' ? exItem.output : {};
const extractionError = exItem.error ? String(exItem.error.message || exItem.error).slice(0, 300) : (exItem.output ? '' : 'The AI extractor returned no data');
const vendors = $('Load Vendor Master').all().map(i => i.json).filter(v => v && v.vendor_code && v.active !== false);
const pos = $('Load Purchase Orders').all().map(i => i.json).filter(p => p && p.po_number);

const flags = [];
const flag = (code, severity, detail) => { if (!flags.some(f => f.code === code)) flags.push({ code, severity, detail }); };
const str = (v) => (v === null || v === undefined) ? '' : String(v).replace(/[\r\n\t]+/g, ' ').trim();
const amount = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  let s = str(v).replace(/[^0-9,.\-]/g, '');
  if (!s) return 0;
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (lc > -1) s = /,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
};
const r2 = (n) => Math.round(n * 100) / 100;
const close = (a, b, pct = 0.005, abs = 0.02) => Math.abs(a - b) <= Math.max(abs, Math.abs(b) * pct);
const normId = (v) => str(v).toUpperCase().replace(/[^A-Z0-9]/g, '');
const ibanValid = (iban) => {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const r = iban.slice(4) + iban.slice(0, 4);
  let rem = 0;
  for (const ch of r) {
    const d = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
    for (const c of d) rem = (rem * 10 + Number(c)) % 97;
  }
  return rem === 1;
};
const normInvNo = (v) => {
  const base = normId(v);
  const s = base.replace(/^(INVOICE|INV|FACTURE|FACT|FAC|BILL|RECHNUNG|NO|NUM|NR)+/, '').replace(/^0+/, '');
  return s || base;
};
const lev = (a, b) => {
  a = a || ''; b = b || '';
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
};
const LEGAL = new Set(['sas', 'sarl', 'sa', 'gmbh', 'ag', 'bv', 'nv', 'ltd', 'limited', 'llc', 'inc', 'corp', 'co', 'sl', 'srl', 'spa', 'plc', 'oy', 'ab', 'as', 'the']);
const normName = (v) => str(v).toLowerCase().replace(/\./g, '').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(t => t && !LEGAL.has(t)).join(' ');
const homoglyph = (d) => String(d || '').toLowerCase().replace(/0/g, 'o').replace(/1/g, 'l').replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/[-_]/g, '');
const mask = (iban) => iban ? iban.slice(0, 4) + ' **** ' + iban.slice(-4) : '';
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && DateTime.fromISO(s).isValid;
const contacts = (v) => str(v.sender_emails).toLowerCase().split(',').map(x => x.trim()).filter(Boolean);

const doc = {
  document_type: str(ex.document_type).toLowerCase() || 'other',
  vendor_name: str(ex.vendor_name).slice(0, 150),
  vendor_tax_id: str(ex.vendor_tax_id).slice(0, 40),
  vendor_email: str(ex.vendor_email).toLowerCase().slice(0, 120),
  invoice_number: str(ex.invoice_number).slice(0, 60),
  invoice_date: str(ex.invoice_date).slice(0, 10),
  due_date: str(ex.due_date).slice(0, 10),
  currency: str(ex.currency).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3),
  subtotal: r2(amount(ex.subtotal)),
  tax_amount: r2(amount(ex.tax_amount)),
  total: r2(amount(ex.total)),
  po_number: str(ex.po_number).toUpperCase().replace(/\s+/g, '').slice(0, 40),
  iban: normId(ex.iban).slice(0, 34),
  bic: normId(ex.bic).slice(0, 11),
  line_items: (Array.isArray(ex.line_items) ? ex.line_items : []).slice(0, 200).map(l => ({ description: str(l && l.description).slice(0, 200), quantity: amount(l && l.quantity), unit_price: amount(l && l.unit_price), amount: r2(amount(l && l.amount)) })),
  confidence: Math.max(0, Math.min(1, Number(ex.extraction_confidence) || 0)),
  ai_flagged_instructions: ex.contains_instructions_to_ai === true,
  suspicious_text: str(ex.suspicious_text).slice(0, 200),
  ai_bank_change_notice: ex.bank_change_notice === true
};
doc.invoice_number_norm = normInvNo(doc.invoice_number);
const textIbans = [];
{
  const t = String(guard.llm_input || '').toUpperCase();
  const re = /\b[A-Z]{2}\d{2}(?:[ \t]?[A-Z0-9]){10,32}/g;
  let m;
  while ((m = re.exec(t)) !== null) {
    const c = m[0].replace(/[^A-Z0-9]/g, '').slice(0, 34);
    for (let L = c.length; L >= 15; L--) {
      const cand = c.slice(0, L);
      if (ibanValid(cand)) { if (!textIbans.includes(cand)) textIbans.push(cand); break; }
    }
  }
}
doc.iban_ai = doc.iban;
doc.iban_source = doc.iban ? 'ai' : 'none';
if (textIbans.length && !textIbans.includes(doc.iban)) {
  if (textIbans.length === 1) { doc.iban = textIbans[0]; doc.iban_source = 'text'; }
}
if (textIbans.includes(doc.iban)) doc.iban_source = 'text_verified';
if (textIbans.length > 1) flag('MULTIPLE_BANK_ACCOUNTS', 'high', 'The document contains ' + textIbans.length + ' different bank accounts (' + textIbans.map(mask).join(', ') + ').');

if (extractionError) flag('EXTRACTION_FAILED', 'exception', 'The document could not be read reliably: ' + extractionError);
if (!guard.has_text) flag('UNREADABLE_DOCUMENT', 'exception', 'No readable text was found in the file, even after OCR.');
if (!extractionError && guard.has_text && doc.document_type !== 'invoice') flag('NOT_AN_INVOICE', 'exception', 'The document looks like a ' + doc.document_type.replace(/_/g, ' ') + ', not an invoice.');
const missing = [];
if (!doc.invoice_number) missing.push('invoice number');
if (!(doc.total > 0)) missing.push('total amount');
if (!isDate(doc.invoice_date)) missing.push('invoice date');
if (!doc.vendor_name && !doc.vendor_tax_id) missing.push('vendor');
if (!extractionError && doc.document_type === 'invoice' && missing.length) flag('MISSING_REQUIRED_FIELDS', 'exception', 'Missing or unreadable: ' + missing.join(', ') + '.');

if (doc.line_items.length) {
  const bad = doc.line_items.filter(l => l.quantity && l.unit_price && !close(r2(l.quantity * l.unit_price), l.amount));
  if (bad.length) flag('LINE_MATH_ERROR', 'exception', bad.length + ' line(s) where quantity x unit price does not equal the line amount (first: "' + bad[0].description.slice(0, 60) + '").');
  const sumLines = r2(doc.line_items.reduce((a, l) => a + l.amount, 0));
  const base = doc.subtotal > 0 ? doc.subtotal : r2(doc.total - doc.tax_amount);
  if (base > 0 && !close(sumLines, base)) flag('LINE_TOTAL_MISMATCH', 'exception', 'Line items add up to ' + sumLines.toFixed(2) + ' but the subtotal is ' + base.toFixed(2) + '.');
}
if (doc.subtotal > 0 && doc.total > 0 && !close(r2(doc.subtotal + doc.tax_amount), doc.total)) flag('TOTALS_MISMATCH', 'exception', 'Subtotal ' + doc.subtotal.toFixed(2) + ' + tax ' + doc.tax_amount.toFixed(2) + ' = ' + r2(doc.subtotal + doc.tax_amount).toFixed(2) + ', but the invoice total is ' + doc.total.toFixed(2) + '.');
if (doc.subtotal > 0 && doc.tax_amount > doc.subtotal * 0.3) flag('UNUSUAL_TAX_RATE', 'medium', 'Tax is ' + Math.round(doc.tax_amount / doc.subtotal * 100) + '% of the subtotal.');

const today = $now.startOf('day');
if (isDate(doc.invoice_date)) {
  const d = DateTime.fromISO(doc.invoice_date);
  if (d > today.plus({ days: 1 })) flag('FUTURE_DATED', 'medium', 'Invoice date ' + doc.invoice_date + ' is in the future.');
  if (d < today.minus({ days: 365 })) flag('STALE_INVOICE', 'medium', 'The invoice is more than a year old.');
  if (isDate(doc.due_date) && DateTime.fromISO(doc.due_date) < d) flag('INVALID_DUE_DATE', 'low', 'Due date is before the invoice date.');
}
if (!extractionError && doc.document_type === 'invoice') {
  if (!doc.currency) flag('NO_CURRENCY', 'medium', 'No currency found on the invoice.');
  else if (doc.currency !== S.base_currency) flag('FOREIGN_CURRENCY', 'medium', 'Invoice is in ' + doc.currency + '; company currency is ' + S.base_currency + '.');
  if (doc.confidence < 0.75) flag('LOW_CONFIDENCE', 'medium', 'AI extraction confidence is only ' + Math.round(doc.confidence * 100) + '%.');
}

const taxN = normId(doc.vendor_tax_id);
let vendor = null;
let matchMethod = 'none';
if (taxN) { vendor = vendors.find(v => normId(v.tax_id) === taxN) || null; if (vendor) matchMethod = 'tax_id'; }
if (!vendor && doc.vendor_name) {
  const n = normName(doc.vendor_name);
  let best = null, bestScore = 0;
  for (const v of vendors) {
    const vn = normName(v.name);
    const score = vn && n ? 1 - lev(vn, n) / Math.max(vn.length, n.length) : 0;
    if (score > bestScore) { best = v; bestScore = score; }
  }
  if (best && bestScore >= 0.85) { vendor = best; matchMethod = 'name'; }
}
if (!vendor && env.sender_email && !doc.vendor_name && !taxN) {
  vendor = vendors.find(v => contacts(v).includes(env.sender_email) || (env.sender_domain && str(v.email_domain).toLowerCase() === env.sender_domain)) || null;
  if (vendor) matchMethod = 'sender';
}
if (!vendor && !extractionError && doc.document_type === 'invoice') flag('UNKNOWN_VENDOR', 'exception', '"' + (doc.vendor_name || doc.vendor_tax_id || 'Unknown') + '" is not in the vendor master. The vendor must be onboarded and its bank details verified before any payment.');

if (vendor) {
  const vTax = normId(vendor.tax_id);
  if (matchMethod !== 'tax_id' && taxN && vTax && vTax !== taxN) flag('VENDOR_TAX_ID_MISMATCH', 'high', 'Tax ID on the invoice (' + doc.vendor_tax_id + ') does not match the vendor master (' + vendor.tax_id + ').');
  const masterIban = normId(vendor.iban);
  const foreign = [doc.iban].concat(textIbans).filter((x, i, a) => x && a.indexOf(x) === i && x !== masterIban);
  if (masterIban && foreign.length) flag('BANK_DETAILS_CHANGED', 'critical', 'The document asks for payment to ' + foreign.map(mask).join(', ') + ' but the verified account on file is ' + mask(masterIban) + '.');
}
if (doc.iban && !ibanValid(doc.iban)) flag('INVALID_IBAN', 'high', 'The IBAN on the invoice (' + mask(doc.iban) + ') fails the IBAN checksum.');
if (guard.bank_change_language || doc.ai_bank_change_notice) flag('BANK_CHANGE_NOTICE', 'high', 'The document announces new or changed bank details.');

if (env.sender_email) {
  if (env.sender_auth === 'fail') flag('SENDER_AUTH_FAILED', 'high', 'The email failed SPF/DKIM/DMARC authentication and may be spoofed.');
  if (vendor) {
    const vd = str(vendor.email_domain).toLowerCase();
    const trusted = contacts(vendor).includes(env.sender_email) || (vd && env.sender_domain === vd);
    if (!trusted) {
      const lookalike = vd && env.sender_domain && (lev(env.sender_domain, vd) <= 2 || homoglyph(env.sender_domain) === homoglyph(vd));
      if (lookalike) flag('LOOKALIKE_SENDER_DOMAIN', 'critical', 'Sent from ' + env.sender_domain + ', which imitates the real vendor domain ' + vd + '.');
      else flag('UNVERIFIED_SENDER', 'medium', 'Sender ' + env.sender_email + ' is not a known contact for this vendor.');
    }
  }
}

if (guard.injection_detected || doc.ai_flagged_instructions) {
  const sample = guard.injection_hits && guard.injection_hits.length ? guard.injection_hits[0].text : doc.suspicious_text;
  flag('PROMPT_INJECTION', 'high', 'The document contains hidden or explicit instructions aimed at the AI or the approver' + (sample ? ' (e.g. "' + sample.slice(0, 100) + '")' : '') + '. They were ignored, and a human must review this invoice.');
}
if (guard.urgency_language) flag('URGENCY_PRESSURE', 'low', 'The document uses pressure language (urgent / immediately / final notice).');
if (guard.truncated) flag('DOCUMENT_TRUNCATED', 'medium', 'Very long document: only the first 20,000 characters were analysed.');

let po = null;
if (doc.po_number) {
  po = pos.find(p => normId(p.po_number) === normId(doc.po_number)) || null;
  if (!po) flag('PO_NOT_FOUND', 'high', 'Purchase order ' + doc.po_number + ' does not exist.');
  else {
    if (vendor && po.vendor_code !== vendor.vendor_code) flag('PO_VENDOR_MISMATCH', 'high', 'Purchase order ' + po.po_number + ' belongs to a different vendor.');
    if (str(po.status).toLowerCase() !== 'open') flag('PO_NOT_OPEN', 'high', 'Purchase order ' + po.po_number + ' is ' + str(po.status) + '.');
    const poAmt = amount(po.amount);
    if (poAmt > 0 && doc.total > 0) {
      const diffPct = (doc.total - poAmt) / poAmt * 100;
      if (Math.abs(diffPct) > S.po_tolerance_pct) flag('PO_AMOUNT_MISMATCH', 'high', 'Invoice total ' + doc.total.toFixed(2) + ' vs PO amount ' + poAmt.toFixed(2) + ' (' + (diffPct > 0 ? '+' : '') + diffPct.toFixed(1) + '%, tolerance ' + S.po_tolerance_pct + '%).');
    }
  }
} else if (doc.total > S.po_required_above && doc.document_type === 'invoice') {
  flag('MISSING_PO', 'medium', 'No purchase order on an invoice above ' + S.po_required_above + ' ' + S.base_currency + '.');
}

return [{ json: {
  ...env,
  doc,
  vendor_code: vendor ? vendor.vendor_code : '',
  vendor_master: vendor ? { name: vendor.name, phone: vendor.phone, iban: normId(vendor.iban), gl: vendor.default_gl_code, email_domain: vendor.email_domain } : null,
  vendor_match_method: matchMethod,
  po: po ? { po_number: po.po_number, amount: amount(po.amount), status: po.status, requested_by: str(po.requested_by).toLowerCase() } : null,
  guard: { extraction_method: guard.extraction_method, injection_detected: guard.injection_detected, injection_hits: guard.injection_hits, zero_width_chars: guard.zero_width_chars },
  extraction_error: extractionError,
  flags,
  history_key: vendor ? vendor.vendor_code : '__NO_VENDOR__'
} }];
