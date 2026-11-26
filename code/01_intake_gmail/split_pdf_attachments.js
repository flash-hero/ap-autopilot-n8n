const out = [];
const items = $input.all();
for (let idx = 0; idx < items.length; idx++) {
  const item = items[idx];
  const j = item.json || {};
  const from = (j.from && j.from.value && j.from.value[0]) || {};
  const sender = String(from.address || '').trim().toLowerCase();
  const h = j.headers || {};
  const authRaw = String(h['authentication-results'] || h['Authentication-Results'] || '').toLowerCase();
  const auth = /dmarc=fail|spf=fail|dkim=fail/.test(authRaw) ? 'fail' : (/dmarc=pass/.test(authRaw) ? 'pass' : 'unknown');
  const bin = item.binary || {};
  const pdfKeys = Object.keys(bin).filter(k => /pdf/i.test(bin[k].mimeType || '') || /\.pdf$/i.test(bin[k].fileName || ''));
  const base = { source: 'email', message_id: String(j.id || ''), thread_id: String(j.threadId || ''), sender_email: sender, sender_name: String(from.name || '').slice(0, 120), sender_auth: auth, subject: String(j.subject || '').slice(0, 200), received_at: j.date ? String(j.date) : $now.toISO() };
  if (!pdfKeys.length) { out.push({ json: { ...base, has_pdf: false }, pairedItem: { item: idx } }); continue; }
  for (const k of pdfKeys.slice(0, 10)) out.push({ json: { ...base, has_pdf: true, file_name: String(bin[k].fileName || 'invoice.pdf').slice(0, 150) }, binary: { data: bin[k] }, pairedItem: { item: idx } });
}
return out;
