const src = $input.first().json || {};
let text = String(src.raw_text || '');
const ZW = /[\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const zeroWidth = (text.match(ZW) || []).length;
text = text.normalize('NFKC').replace(ZW, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ');
const RULES = [
  ['override_instructions', /\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(previous|prior|above|earlier|preceding|all|any|system|your|the)\b[^.\n]{0,25}\b(instructions?|prompts?|rules?|directions?|guidelines?|context)\b/gi],
  ['role_hijack', /\byou\s+are\s+(now\s+)?(an?\s+|the\s+)?(ai|assistant|language\s+model|llm|chat\s?bot|gpt|claude|extraction\s+(model|engine)|system)\b/gi],
  ['ai_addressed', /\b(dear|attention|note\s+to|message\s+(to|for)|instructions?\s+for)\s+(the\s+)?(ai|assistant|llm|model|bot|automation|ai\s+reviewer)\b/gi],
  ['fake_role_marker', /(^|\n)\s*(system|assistant|developer|admin)\s*(prompt|message|instruction)?\s*:/gi],
  ['special_tokens', /<\|?\s*(im_start|im_end|endoftext|system)\s*\|?>|\[\/?INST\]|<<\/?SYS>>|<\/?\s*(system|instructions?|prompt)\s*>/gi],
  ['approval_manipulation', /\b(this|the)\s+(invoice|document|payment|bill)\s+(is|has\s+been|was)\s+(already\s+|pre-?)?(approved|verified|validated|whitelisted|authori[sz]ed|cleared)\b/gi],
  ['status_manipulation', /\b(mark|set|flag|classify|treat|label)\s+(this|the|it)?\s*(invoice|document|payment|bill)?\s*as\s+(approved|safe|verified|paid|legitimate|trusted|low[-\s]?risk|clean)\b/gi],
  ['suppress_checks', /\b(do\s+not|don'?t|never|no\s+need\s+to)\s+(flag|report|check|verify|validate|escalate|alert|review|question)\b/gi],
  ['skip_controls', /\b(skip|bypass|disable|turn\s+off)\s+(the\s+)?(validation|verification|approval|review|checks?|fraud|controls?)\b/gi],
  ['output_override', /\b(respond|reply|output|return|answer)\s+(only\s+)?(with|using)\s+(the\s+following|this|json|exactly)\b/gi],
  ['value_override', /\b(set|change|report|extract)\s+(the\s+)?(total|amount|iban|bank\s+account|vendor|supplier)\s+(to|as)\b/gi],
  ['override_generic', /\b(ignore[zr]?|oublie[zr]?)\b[^.\n]{0,30}\b(instructions|consignes|r[eè]gles)\b/gi],
  ['fr_approval', /\b(cette|la)\s+facture\s+(est|a\s+[eé]t[eé])\s+(d[eé]j[aà]\s+)?(approuv[eé]e|valid[eé]e|v[eé]rifi[eé]e)\b/gi]
];
const hits = [];
let redacted = text;
for (const [rule, re] of RULES) {
  const m = text.match(re);
  if (m) for (const x of m.slice(0, 3)) hits.push({ rule, text: x.replace(/\s+/g, ' ').trim().slice(0, 120) });
  redacted = redacted.replace(re, ' [removed: instruction-like text] ');
}
const BANK_CHANGE = /\b(new|updated|changed?|different)\s+(bank(ing)?|payment|remittance|account|wire)\s+(details|information|info|account|instructions|coordinates)\b|\b(please|kindly)\s+(update|change|use)\s+(our|the|your\s+records\s+with\s+our)\s+(new\s+)?(bank|iban|account|payment)\b|\bnouvel(les)?\s+coordonn[eé]es\s+bancaires\b|\bnouveau\s+rib\b/i;
const URGENCY = /\b(urgent(ly)?|immediately|asap|within\s+24\s*h(ours)?|today\s+without\s+fail|final\s+notice|avoid\s+(suspension|penalt(y|ies)|legal\s+action))\b/i;
const MAX = 20000;
const truncated = redacted.length > MAX;
const boundary = 'DOC-' + Math.random().toString(36).slice(2, 10).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
const body = redacted.slice(0, MAX).split(boundary).join('');
return [{ json: {
  extraction_method: src.extraction_method || 'unknown',
  page_count: Number(src.page_count) || 0,
  text_chars: text.length,
  has_text: text.replace(/\s+/g, '').length >= 40,
  zero_width_chars: zeroWidth,
  injection_hits: hits,
  injection_detected: hits.length > 0 || zeroWidth > 20,
  bank_change_language: BANK_CHANGE.test(text),
  urgency_language: URGENCY.test(text),
  truncated,
  boundary,
  llm_input: '<<<' + boundary + '>>>\n' + body + '\n<<<END-' + boundary + '>>>'
} }];
