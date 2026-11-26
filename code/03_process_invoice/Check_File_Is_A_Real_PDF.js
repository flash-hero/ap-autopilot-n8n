const MAX_BYTES = 10 * 1024 * 1024;
const item = $input.first();
const meta = item.json || {};
const bin = item.binary && item.binary.data;
const problems = [];
let bytes = 0;
if (!bin) {
  problems.push('No file was attached.');
} else {
  const buf = await this.helpers.getBinaryDataBuffer(0, 'data');
  bytes = buf.length;
  const magic = buf.subarray(0, 5).toString('latin1');
  if (bytes === 0) problems.push('The file is empty.');
  if (bytes > MAX_BYTES) problems.push('The file is larger than 10 MB.');
  if (magic !== '%PDF-') problems.push('The file is not a real PDF (wrong file signature).');
}
return [{ json: { ...meta, file_bytes: bytes, file_ok: problems.length === 0, file_problems: problems }, binary: item.binary }];
