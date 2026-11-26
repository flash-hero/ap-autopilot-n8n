const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const e = $input.first().json;
const exec = e.execution || {};
const wf = e.workflow || {};
const err = exec.error || e.trigger?.error || {};
const subject = '[AP ALERT] ' + (wf.name || 'Unknown workflow') + ' failed at "' + (exec.lastNodeExecuted || 'unknown node') + '"';
const html = '<h2 style="color:#b42318">Workflow failure</h2>'
  + '<table cellpadding="6" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">'
  + '<tr><td><b>Workflow</b></td><td>' + esc(wf.name) + ' (' + esc(wf.id) + ')</td></tr>'
  + '<tr><td><b>Failed node</b></td><td>' + esc(exec.lastNodeExecuted) + '</td></tr>'
  + '<tr><td><b>Error</b></td><td>' + esc(err.message) + '</td></tr>'
  + '<tr><td><b>Mode</b></td><td>' + esc(exec.mode) + '</td></tr>'
  + '<tr><td><b>Execution</b></td><td>' + (exec.url ? '<a href="' + esc(exec.url) + '">Open execution ' + esc(exec.id) + '</a>' : esc(exec.id)) + '</td></tr>'
  + '</table>'
  + '<p style="font-family:Arial,sans-serif;font-size:13px;color:#555">No invoice is ever auto-paid after a failure: the invoice stays in its last recorded status in ap_invoices until someone re-runs it.</p>';
return [{ json: { subject, html, workflow_name: wf.name || '', error_message: String(err.message || '').slice(0, 500), execution_id: String(exec.id || '') } }];
