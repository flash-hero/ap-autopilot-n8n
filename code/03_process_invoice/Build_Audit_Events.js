const d = $('Score Risk And Decide').first().json;
return d.audit_events.map(e => ({ json: { ref: d.ref, event: e.event, actor: 'ap-autopilot', details: String(e.details).slice(0, 2000), execution_id: String($execution.id) } }));
