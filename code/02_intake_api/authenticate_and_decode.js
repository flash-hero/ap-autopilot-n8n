const req = $('Receive Invoice (API)').first().json || {};
const headers = req.headers || {};
const body = (req.body && typeof req.body === 'object') ? req.body : {};
const expected = String(($input.first().json || {}).value || '');
const provided = String(headers['x-api-key'] || '');
const safeEqual = (a, b) => {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};
const fail = (code, error) => [{ json: { ok: false, http_status: code, error } }];
if (!expected) return fail(500, 'API key is not configured in ap_settings.');
if (!safeEqual(provided, expected)) return fail(401, 'Missing or invalid x-api-key header.');
const b64 = String(body.file_base64 || '').replace(/^data:[^;,]+;base64,/, '').replace(/\s+/g, '');
if (!b64) return fail(400, 'file_base64 is required (the PDF encoded as base64).');
if (b64.length > 14 * 1024 * 1024) return fail(413, 'The file is larger than 10 MB.');
if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return fail(400, 'file_base64 is not valid base64.');
const buf = Buffer.from(b64, 'base64');
const fileName = (String(body.file_name || 'invoice.pdf').replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 120)) || 'invoice.pdf';
const email = String(body.sender_email || '').trim().toLowerCase();
if (email && !/^[^@\s]{1,64}@[^@\s]{1,190}$/.test(email)) return fail(400, 'sender_email is not a valid email address.');
const data = await this.helpers.prepareBinaryData(buf, fileName, 'application/pdf');
return [{
  json: {
    ok: true,
    source: 'api',
    message_id: String(body.external_ref || '').slice(0, 120),
    sender_email: email,
    sender_name: String(body.sender_name || '').slice(0, 120),
    sender_auth: 'unknown',
    subject: '',
    file_name: fileName,
    received_at: $now.toISO()
  },
  binary: { data }
}];
