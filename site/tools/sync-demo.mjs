// Recomputes the precomputed folder/method/reason/confidence/needsReview fields in
// data/demo.json from the seeded rules + AI suggestions, so the JSON always matches
// what the demo engine does. Run: node tools/sync-demo.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { classify } from '../src/engine.js';

const path = new URL('../data/demo.json', import.meta.url);
const data = JSON.parse(readFileSync(path, 'utf8'));
for (const doc of data.docs) {
  const r = classify(doc, data.rules, {}, data.reviewThreshold);
  Object.assign(doc, { folder: r.folder, method: r.method, reason: r.reason, confidence: r.confidence, needsReview: r.needsReview });
}
writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
const counts = {};
for (const d of data.docs) counts[d.folder] = (counts[d.folder] || 0) + 1;
console.log(counts, 'to check:', data.docs.filter((d) => d.needsReview).map((d) => d.filename));
