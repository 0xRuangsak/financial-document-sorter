// Pure filing logic for the demo: a manual move beats every rule, rules beat the AI.

export const FIELD_LABELS = { vendor: 'vendor', filename: 'name', text: 'text' };

const reCache = new Map();

function compile(rule) {
  if (rule.op === 'matches') {
    let src = rule.value;
    let flags = '';
    if (src.startsWith('(?i)')) { src = src.slice(4); flags = 'i'; }
    return new RegExp(src, flags);
  }
  return null;
}

/** Returns the text that made the rule match, or null. */
export function ruleMatch(rule, doc) {
  const hay = String(doc[rule.field] ?? '');
  if (rule.op === 'matches') {
    if (!reCache.has(rule.value)) reCache.set(rule.value, compile(rule));
    const m = hay.match(reCache.get(rule.value));
    return m ? (m[2] || m[0]) : null;
  }
  const needle = String(rule.value).trim().toLowerCase();
  if (!needle) return null;
  const i = hay.toLowerCase().indexOf(needle);
  return i === -1 ? null : hay.slice(i, i + needle.length);
}

export function describeRule(rule) {
  if (rule.op === 'matches') return `${rule.field} matches ${rule.value}`;
  return `${rule.field} contains "${rule.value}"`;
}

/** Decide where one document goes. */
export function classify(doc, rules, overrides = {}, threshold = 0.72) {
  const o = overrides[doc.id];
  if (o) {
    return {
      folder: o.folder, method: 'You', confidence: 1, needsReview: false,
      reason: o.kept ? `You checked it and kept it in ${o.folder}.` : `You moved it to ${o.folder}. Rules and the AI won't move it back.`,
    };
  }
  const ordered = [...rules].sort((a, b) => b.priority - a.priority);
  for (const rule of ordered) {
    const hit = ruleMatch(rule, doc);
    if (hit == null) continue;
    let reason = `Filed in ${rule.folder} by your rule “${rule.name}”: the ${FIELD_LABELS[rule.field]} contains “${hit}”.`;
    if (doc.ai.folder !== rule.folder) reason += ` The AI would have said ${doc.ai.folder}.`;
    return { folder: rule.folder, method: `Rule: ${rule.name}`, ruleId: rule.id, confidence: 1, needsReview: false, reason };
  }
  return {
    folder: doc.ai.folder, method: 'AI', confidence: doc.ai.confidence,
    needsReview: doc.ai.confidence < threshold, reason: doc.ai.reason,
  };
}

export function band(confidence) {
  const pct = Math.round(confidence * 100);
  if (pct >= 90) return { word: 'Sure', pct, cls: 'badge-sure' };
  if (pct >= 72) return { word: 'Likely', pct, cls: 'badge-likely' };
  return { word: 'Check', pct, cls: 'badge-check' };
}
