// In-browser demo: sorts a fictional client's pile with precomputed data.
import { COUNTER_KEYS } from './config.js';
import { hit } from './counter.js';
import { track, trackOnce } from './analytics.js';
import { band, classify, ruleMatch } from './engine.js';
import { thumb } from './thumbs.js';

const $ = (sel) => document.querySelector(sel);
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const STAGGER = 250;
const FLIGHT = 520;
const FIELD_NAMES = { vendor: 'vendor', filename: 'file name', text: 'text' };

let data;
let seededRules;
let demoStarted = false;
let startedAt = 0;
const stepsDone = new Set();

/** One funnel step, once per page load; demo_complete once sorted and shared. */
function step(name, properties = {}) {
  if (stepsDone.has(name)) return;
  stepsDone.add(name);
  const seconds = startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0;
  track('demo_step', { step: name, seconds_since_start: seconds, ...properties });
  if (stepsDone.has('sorted') && stepsDone.has('share_open')) {
    trackOnce('demo_complete', 'demo_complete', { seconds_since_start: seconds, steps: [...stepsDone] });
  }
}
let runToken = 0;
const state = {};
// The mocked client share. Survives Reset only as far as the link number goes.
const share = { revoked: false, version: 1, uploads: [] };

function freshState() {
  Object.assign(state, {
    sorted: false,
    sorting: false,
    filed: [], // ids, in the order they landed
    rules: seededRules.map((r) => ({ ...r })),
    overrides: {},
    results: {},
    folderFilter: null,
    ruleFilter: null,
    query: '',
    flash: new Set(),
    rowIn: new Set(),
    moving: null, // id of the queue item showing the Move picker
    userRuleCount: 0,
    view: 'list', // 'list' (filing) or 'records'
  });
}

const docById = (id) => data.docs.find((d) => d.id === id);
const resultOf = (id) => state.results[id];

function recompute() {
  for (const doc of data.docs) state.results[doc.id] = classify(doc, state.rules, state.overrides, data.reviewThreshold);
}

// ---------- formatting ----------
const money = (n, cur) => n == null ? null : new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).format(n);
const day = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const fname = (name) => esc(name).replace(/([_\-.])/g, '$1<wbr>');
const ext = (name) => (name.split('.').pop() || '').toUpperCase();

function confBadge(r) {
  if (r.method === 'You') return '';
  const b = band(r.confidence);
  return `<span class="${b.cls}" title="Confidence">${b.word} ${b.pct}%</span>`;
}
function methodPill(r) {
  if (r.method === 'You') return '<span class="badge-you">You</span>';
  if (r.method === 'AI') return '<span class="badge border border-line bg-paper text-slate">AI</span>';
  return `<span class="badge bg-teal-50 text-teal-700">${esc(r.method)}</span>`;
}
const folderIcon = (size = 14) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 6.5A2.5 2.5 0 0 1 4.5 4H9l2 2.5h8.5A2.5 2.5 0 0 1 22 9v8.5a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 17.5z" fill="#F2B544"/></svg>`;
const folderPill = (f) => `<span class="badge border border-manila/70 bg-manila-50 text-ink">${folderIcon(12)}${esc(f)}</span>`;

// ---------- folders ----------
function renderFolders(bump = new Set()) {
  const counts = Object.fromEntries(data.folders.map((f) => [f, 0]));
  for (const id of state.filed) counts[resultOf(id).folder]++;
  $('#folders').innerHTML = data.folders.map((f) => {
    const pressed = state.folderFilter === f;
    return `<button type="button" class="folder-tile flex min-w-0 flex-col items-center rounded-xl border px-1 py-2.5 text-center transition-colors ${pressed ? 'border-teal bg-teal-50' : 'border-line bg-white'} ${state.sorted ? 'hover:border-teal cursor-pointer' : 'cursor-default'} ${bump.has(f) ? 'is-bumped' : ''}"
      data-folder="${esc(f)}" aria-pressed="${pressed}" ${state.sorted ? '' : 'aria-disabled="true"'} aria-label="${esc(f)}: ${counts[f]} document${counts[f] === 1 ? '' : 's'}${state.sorted ? '. Show only this folder' : ''}">
      <span class="relative block" aria-hidden="true">
        <svg width="46" height="36" viewBox="0 0 46 36"><path d="M2 6a4 4 0 0 1 4-4h11l4 4h19a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z" fill="#F2B544"/><path d="M2 12h42v18a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z" fill="#F6C766"/></svg>
        <span class="tnum absolute inset-x-0 top-[13px] text-sm font-bold text-ink">${counts[f]}</span>
      </span>
      <span class="mt-1.5 text-[11px] font-semibold leading-tight text-ink sm:text-xs">${esc(f)}</span>
    </button>`;
  }).join('');
}

// ---------- pile ----------
function renderPile() {
  const ul = $('#pile-cards');
  ul.innerHTML = data.docs.map((d, i) => {
    const rot = [-3, 2, -1.5, 3, -2.5, 1, 2.5, -1, 1.5, -3, 2, -2, 1][i % 13];
    return `<li class="pile-card flex min-w-0 items-center gap-2.5 rounded-lg border border-line bg-white p-2.5 shadow-sm" style="transform: rotate(${rot}deg)" data-id="${d.id}">
      <span class="shrink-0">${thumb(d.kind)}</span>
      <span class="min-w-0">
        <span class="block [overflow-wrap:anywhere] font-mono text-[11.5px] font-semibold leading-snug text-ink">${fname(d.filename)}</span>
        <span class="mt-0.5 block text-[11px] text-slate">${ext(d.filename)}${d.kind === 'photo' ? ' · phone photo' : ''}</span>
      </span>
    </li>`;
  }).join('');
  $('#pile-count').textContent = data.docs.length;
}

// ---------- filed list ----------
function matchesQuery(doc, r) {
  const q = state.query.trim().toLowerCase();
  if (!q) return true;
  const rec = doc.record || {};
  const hay = [doc.filename, doc.vendor, doc.type, doc.text, r.folder, r.method, rec.autoName, rec.docType, rec.payer, rec.last4].join(' ').toLowerCase();
  return q.split(/\s+/).every((t) => hay.includes(t));
}

function renderList() {
  const rule = state.rules.find((x) => x.id === state.ruleFilter);
  const shown = state.filed.filter((id) => {
    const doc = docById(id);
    const r = resultOf(id);
    if (state.folderFilter && r.folder !== state.folderFilter) return false;
    if (rule && ruleMatch(rule, doc) == null) return false;
    return matchesQuery(doc, r);
  });
  $('#filed-list').hidden = state.view !== 'list';
  $('#records-cue').hidden = !state.sorted || state.view === 'records';
  $('#records').hidden = state.view !== 'records';
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));
  renderRecords(shown);
  $('#filed-list').innerHTML = shown.map((id) => {
    const d = docById(id);
    const r = resultOf(id);
    const meta = [d.type, d.vendor, money(d.amount, d.currency), day(d.date)].filter(Boolean).map(esc).join(' · ');
    const cls = [state.flash.has(id) ? 'row-flash' : '', state.rowIn.has(id) ? 'row-in' : ''].join(' ');
    return `<li class="flex gap-3 p-4 ${cls}" data-id="${id}">
      <span class="mt-0.5 shrink-0">${thumb(d.kind)}</span>
      <div class="min-w-0 flex-1">
        <p class="[overflow-wrap:anywhere] font-mono text-[13px] font-semibold">${fname(d.filename)}</p>
        <p class="tnum mt-0.5 text-xs text-slate">${meta}</p>
        <div class="mt-2 flex flex-wrap items-center gap-1.5">
          ${folderPill(r.folder)} ${methodPill(r)} ${confBadge(r)}
          ${r.needsReview ? '<span class="badge border border-check/40 text-check">To check</span>' : ''}
        </div>
        <p class="mt-1.5 text-sm leading-relaxed text-slate">${esc(r.reason)}</p>
      </div>
    </li>`;
  }).join('');
  state.flash.clear();
  state.rowIn.clear();
  $('#filed-empty').hidden = shown.length > 0 || state.filed.length === 0;
  $('#result-count').textContent = shown.length === state.filed.length
    ? `${state.filed.length} of ${data.docs.length} filed`
    : `Showing ${shown.length} of ${state.filed.length}`;
  $('#clear-filters').hidden = !(state.query || state.folderFilter || state.ruleFilter);
}

function renderChips() {
  $('#rule-chips').innerHTML = state.rules.map((r) =>
    `<button type="button" class="chip ${r.seeded ? '' : 'border-manila'}" data-rule="${r.id}" aria-pressed="${state.ruleFilter === r.id}" title="Show documents this rule matches">${esc(r.name)}</button>`
  ).join('');
}

// ---------- To check queue ----------
function renderQueue() {
  const ids = state.filed.filter((id) => resultOf(id).needsReview);
  const count = $('#queue-count');
  count.textContent = state.sorted && ids.length === 0 ? 'All checked' : String(ids.length);
  count.className = ids.length ? 'badge-check' : state.sorted ? 'badge-sure' : 'badge bg-paper text-slate';
  const empty = $('#queue-empty');
  empty.hidden = ids.length > 0;
  empty.textContent = !state.filed.length
    ? 'Sort the pile first. Anything the AI is unsure about waits here with its reason.'
    : state.sorted ? 'Nothing left to check. Every document is filed with a reason.' : 'Sorting…';
  $('#queue').innerHTML = ids.map((id) => {
    const d = docById(id);
    const r = resultOf(id);
    const moving = state.moving === id;
    const options = data.folders.filter((f) => f !== r.folder).map((f) => `<option>${esc(f)}</option>`).join('');
    return `<li class="rounded-lg border border-line p-3" data-id="${id}">
      <div class="flex items-start justify-between gap-2">
        <p class="min-w-0 break-all font-mono text-[12.5px] font-semibold">${esc(d.filename)}</p>
        ${confBadge(r)}
      </div>
      <p class="mt-1 text-xs text-slate">AI put it in <strong class="text-ink">${esc(r.folder)}</strong></p>
      <p class="mt-1 text-sm leading-relaxed text-slate">${esc(r.reason)}</p>
      <div class="mt-2.5 flex flex-wrap gap-2">
        <button type="button" class="btn-secondary px-3 py-1.5 text-xs" data-keep="${id}">Keep in ${esc(r.folder)}</button>
        <button type="button" class="btn-quiet text-xs" data-move-toggle="${id}" aria-expanded="${moving}" aria-controls="move-${id}">Move…</button>
      </div>
      <div id="move-${id}" class="mt-2 flex gap-2" ${moving ? '' : 'hidden'}>
        <label for="move-select-${id}" class="sr-only">Move ${esc(d.filename)} to</label>
        <select id="move-select-${id}" class="field py-1.5 text-xs">${options}</select>
        <button type="button" class="btn-primary shrink-0 px-3 py-1.5 text-xs" data-move="${id}">Move</button>
      </div>
    </li>`;
  }).join('');
}

// ---------- records ----------
function recordBits(d) {
  const rec = d.record;
  const amount = rec.amount != null ? money(rec.amount, d.currency) : rec.quantity;
  return {
    rec,
    amount,
    acct: rec.last4 ? `••••${rec.last4}` : null,
  };
}

function renderRecords(shown) {
  const rows = [];
  const cards = [];
  for (const id of shown) {
    const d = docById(id);
    const r = resultOf(id);
    const { rec, amount, acct } = recordBits(d);
    const check = r.needsReview ? ' <span class="badge border border-check/40 text-check">To check</span>' : '';
    const fileCell = `<p class="[overflow-wrap:anywhere] font-mono text-[11.5px] text-slate"><span class="sr-only">Original name: </span>${fname(d.filename)} <span aria-hidden="true">→</span></p>
      <p class="mt-0.5 [overflow-wrap:anywhere] font-mono text-[12.5px] font-semibold text-ink"><span class="sr-only">Auto-name: </span>${fname(rec.autoName)}</p>`;
    const amountHtml = amount ? `<span class="block text-[11px] text-slate">${esc(rec.amountLabel)}</span><span class="font-semibold">${esc(amount)}</span>` : '<span class="text-slate">—</span>';
    rows.push(`<tr class="align-top ${state.flash.has(id) ? 'row-flash' : ''}" data-id="${id}">
      <td class="w-[38%] px-4 py-3">${fileCell}<div class="mt-1.5">${folderPill(r.folder)}</div></td>
      <td class="px-3 py-3"><span class="font-medium">${esc(rec.docType)}</span>${check}</td>
      <td class="px-3 py-3 text-slate">${esc(rec.payer)}${acct ? `<span class="tnum mt-0.5 block font-mono text-xs"><span class="sr-only">Account </span>${esc(acct)}</span>` : ''}</td>
      <td class="tnum whitespace-nowrap px-3 py-3 text-slate">${esc(rec.period)}</td>
      <td class="tnum whitespace-nowrap px-4 py-3 text-right">${amountHtml}</td>
    </tr>`);
    const dl = [
      ['Type', esc(rec.docType) + check],
      ['Payer / from', esc(rec.payer)],
      ['Year / date', esc(rec.period)],
      [rec.amountLabel ? esc(rec.amountLabel) : 'Key amount', amount ? `<span class="font-semibold">${esc(amount)}</span>` : '—'],
      ...(acct ? [['Account', `<span class="font-mono">${esc(acct)}</span>`]] : []),
    ].map(([k, v]) => `<div class="min-w-0"><dt class="text-[11px] text-slate">${k}</dt><dd class="tnum text-sm">${v}</dd></div>`).join('');
    cards.push(`<li class="p-4" data-id="${id}">${fileCell}<div class="mt-1.5">${folderPill(r.folder)}</div>
      <dl class="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2">${dl}</dl></li>`);
  }
  $('#records-rows').innerHTML = rows.join('');
  $('#records-cards').innerHTML = cards.join('');
}

// ---------- checklist ----------
const STATUS = {
  received: { word: 'Received', cls: 'text-sure', ring: 'bg-sure/10', icon: '<path d="M5 12.5l4.5 4.5L19 7.5"/>' },
  review: { word: 'Needs review', cls: 'text-likely', ring: 'bg-likely/10', icon: '<path d="M12 6v7"/><path d="M12 17.5v.5"/>' },
  missing: { word: 'Missing', cls: 'text-check', ring: 'bg-check/10', icon: '<circle cx="12" cy="12" r="6" stroke-dasharray="3 3"/>' },
};

function checklistItems() {
  return data.checklist.map((item) => {
    const docs = state.filed.map(docById).filter((d) => d.record.docType === item.docType);
    const status = !docs.length ? 'missing' : docs.some((d) => resultOf(d.id).needsReview) ? 'review' : 'received';
    return { ...item, docs, status };
  });
}

function statusIcon(st) {
  const s = STATUS[st];
  return `<span class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${s.ring} ${s.cls}" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${s.icon}</svg></span>`;
}

/** One checklist row. `forClient` hides firm-only detail (confidence, To check). */
function checklistRow(item, forClient = false) {
  const s = STATUS[item.status];
  let detail;
  if (item.status === 'missing') detail = forClient ? 'Not received yet. Please upload it.' : 'Not received yet.';
  else if (forClient) detail = item.status === 'review' ? 'Received. Your preparer is checking it.' : 'Received. Thank you.';
  else {
    detail = item.docs.map((d) => {
      const flag = resultOf(d.id).needsReview ? ' <span class="text-likely">(in To check)</span>' : '';
      return `<span class="font-mono text-[11px]">${fname(d.record.autoName)}</span>${flag}`;
    }).join('<br>');
  }
  return `<li class="flex items-start gap-2.5 rounded-lg border border-line p-2.5" data-check="${item.id}" data-status="${item.status}">
    ${statusIcon(item.status)}
    <div class="min-w-0 flex-1">
      <div class="flex flex-wrap items-baseline justify-between gap-x-2">
        <p class="text-sm font-semibold">${esc(item.label)}</p>
        <span class="text-xs font-semibold ${s.cls}">${s.word}</span>
      </div>
      <p class="mt-0.5 [overflow-wrap:anywhere] text-xs leading-relaxed text-slate">${detail}</p>
    </div>
  </li>`;
}

function checklistSummary(items) {
  const n = (st) => items.filter((i) => i.status === st).length;
  return { received: n('received'), review: n('review'), missing: n('missing') };
}

function renderChecklist() {
  const list = $('#checklist');
  const count = $('#checklist-count');
  if (!state.filed.length) {
    list.innerHTML = data.checklist.map((i) => `<li class="flex items-center gap-2.5 rounded-lg border border-dashed border-line p-2.5 text-sm text-slate">${esc(i.label)}</li>`).join('');
    count.textContent = `${data.checklist.length} items`;
    count.className = 'badge bg-paper text-slate tnum';
  } else {
    const items = checklistItems();
    const sum = checklistSummary(items);
    list.innerHTML = items.map((i) => checklistRow(i)).join('');
    count.textContent = `${sum.received} of ${items.length} received`;
    count.className = sum.received === items.length ? 'badge-sure' : 'badge bg-paper text-ink tnum';
  }
  for (const b of [$('#share-btn'), $('#share-btn-2')]) b.disabled = !state.sorted;
  if (state.sorted) $('#share-btn').removeAttribute('aria-describedby');
  else $('#share-btn').setAttribute('aria-describedby', 'share-hint');
}

// ---------- share with client (mock) ----------
const shareUrl = () => `https://clerkbox.example/s/demo-ortiz-2025${share.version > 1 ? `-v${share.version}` : ''}`;
let shareOpener = null;

function shareStatus(text) { $('#share-status').textContent = text; }

function renderShare() {
  const link = $('#share-link');
  link.value = shareUrl();
  link.classList.toggle('line-through', share.revoked);
  link.classList.toggle('text-slate', share.revoked);
  const badge = $('#share-state');
  badge.textContent = share.revoked ? 'Revoked' : 'Active';
  badge.className = share.revoked ? 'badge-check' : 'badge-sure';
  $('#share-copy').disabled = share.revoked;
  const rv = $('#share-revoke');
  rv.textContent = share.revoked ? 'Make a new link' : 'Revoke link';
  rv.dataset.mode = share.revoked ? 'new' : 'revoke';
  for (const c of ['border-check/40', 'text-check', 'hover:border-check', 'hover:text-check']) rv.classList.toggle(c, !share.revoked);
  $('#preview-url').textContent = shareUrl();
  renderClientView();
}

function renderClientView() {
  const c = data.client;
  const head = `<div class="flex items-start gap-3 border-b border-line px-4 py-3 sm:px-6">
      <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-ink text-sm font-bold text-white" aria-hidden="true">FT</span>
      <div class="min-w-0">
        <p class="font-bold leading-snug">${esc(c.name)} — shared by ${esc(c.firm)}</p>
        <p class="text-sm text-slate">Tax year ${esc(c.taxYear)} · Your preparer: ${esc(c.preparer)}</p>
      </div>
    </div>`;
  if (share.revoked) {
    $('#client-view').innerHTML = `${head}<div class="px-4 py-8 sm:px-6"><div class="rounded-xl border border-check/30 bg-check/5 p-6 text-center">
      <p class="font-semibold text-ink">This link is no longer active.</p>
      <p class="mt-1 text-sm text-slate">${esc(c.firm)} turned it off. Ask them for a new link.</p></div></div>`;
    return;
  }
  const items = checklistItems();
  const sum = checklistSummary(items);
  const uploads = share.uploads.length
    ? `<ul class="mt-3 space-y-1.5" aria-label="Files you added">${share.uploads.map((f) => `<li class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-lg bg-paper px-3 py-2 text-xs"><span class="min-w-0 [overflow-wrap:anywhere] font-mono font-semibold">${esc(f.name)}</span><span class="text-slate">${esc(f.size)} · not uploaded (demo)</span></li>`).join('')}</ul>`
    : '';
  const ready = data.readyForClient.map((f, i) => `<li class="flex items-center gap-3 rounded-lg border border-line p-3">
      <span class="shrink-0">${thumb('pdf')}</span>
      <div class="min-w-0 flex-1">
        <p class="[overflow-wrap:anywhere] text-sm font-semibold">${esc(f.filename)}</p>
        <p class="mt-0.5 text-xs text-slate">${esc(f.note)}</p>
      </div>
      <button type="button" class="btn-secondary shrink-0 px-3 py-1.5 text-xs" data-download="${i}" aria-label="Download ${esc(f.filename)}">Download</button>
    </li>`).join('');
  $('#client-view').innerHTML = `${head}
    <div class="grid gap-6 px-4 py-4 sm:px-6 md:grid-cols-2">
      <div class="min-w-0">
        <h4 class="font-bold">What we still need</h4>
        <p class="tnum mt-0.5 text-sm text-slate">${sum.received} received · ${sum.review} being checked · ${sum.missing} missing</p>
        <ul class="mt-3 space-y-2" aria-label="Checklist">${items.map((i) => checklistRow(i, true)).join('')}</ul>
      </div>
      <div class="min-w-0 space-y-5">
        <div>
          <h4 class="font-bold">Ready for you</h4>
          <ul class="mt-2 space-y-2">${ready}</ul>
          <p class="mt-2 text-xs text-slate">Demo download: a one-page sample PDF made in your browser, not a real letter.</p>
        </div>
        <div>
          <h4 class="font-bold">Upload files</h4>
          <label for="client-upload" class="dropzone mt-2 flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed border-line px-4 py-3 text-center transition-colors hover:border-teal focus-within:border-teal focus-within:ring-2 focus-within:ring-teal/30">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-teal" aria-hidden="true"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>
            <span class="mt-1.5 text-sm font-semibold">Drop files here or <span class="text-teal underline">choose files</span></span>
            <span class="mt-0.5 text-xs text-slate">PDFs, phone photos, spreadsheets</span>
            <input id="client-upload" type="file" multiple class="sr-only" aria-describedby="upload-note">
          </label>
          <p id="upload-note" class="mt-2 text-xs text-slate">In the real app this goes to your inbox; nothing leaves your browser here.</p>
          ${uploads}
        </div>
      </div>
    </div>`;
}

function addUploads(files) {
  const kb = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
  const added = [...files].map((f) => ({ name: f.name, size: kb(f.size) }));
  if (!added.length) return;
  share.uploads.push(...added);
  step('client_upload', { files: added.length });
  renderClientView();
  shareStatus(`${added.length} file${added.length === 1 ? '' : 's'} added in the preview. Nothing was uploaded; in the real app ${added.length === 1 ? 'it goes' : 'they go'} to your inbox.`);
  $('#client-upload')?.focus();
}

/** A tiny valid one-page PDF, built by hand so the demo needs no library. ASCII only. */
function samplePdf(lines) {
  const pdfEsc = (t) => t.replace(/[\\()]/g, '\\$&');
  const body = `BT /F1 12 Tf 72 730 Td 18 TL ${lines.map((l) => `(${pdfEsc(l)}) Tj T*`).join(' ')} ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([out], { type: 'application/pdf' });
}

function downloadReady(i) {
  const f = data.readyForClient[i];
  if (!f || share.revoked) return;
  step('download', { file: f.filename });
  const blob = samplePdf([
    'SAMPLE - Clerkbox demo file',
    '',
    'Engagement letter, tax year 2025',
    'From: Fernhill Tax & Bookkeeping (a fictional firm)',
    'To: Ortiz Design Studio LLC (a fictional client)',
    '',
    'This one-page file was generated in your browser by the Clerkbox demo.',
    'It is not a real engagement letter and has no legal effect.',
  ]);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = f.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  shareStatus(`Downloaded a sample “${f.filename}”.`);
}

function openShare(trigger) {
  if (!state.sorted) return;
  hit(COUNTER_KEYS.demoShareOpen);
  step('share_link_create');
  step('share_open', { link_active: !share.revoked });
  shareOpener = trigger || document.activeElement;
  shareStatus('');
  renderShare();
  const dlg = $('#share-dialog');
  dlg.showModal();
  dlg.scrollTop = 0;
  (share.revoked ? $('#share-revoke') : $('#share-copy')).focus();
}

async function copyLink() {
  const input = $('#share-link');
  try {
    await navigator.clipboard.writeText(input.value);
    shareStatus('Link copied. (It is a demo link and opens nothing.)');
  } catch {
    input.select();
    shareStatus('Link selected. Press Ctrl+C or ⌘C to copy. (It is a demo link and opens nothing.)');
  }
}

function toggleRevoke() {
  if (share.revoked) {
    share.revoked = false;
    share.version++;
    share.uploads = [];
    renderShare();
    shareStatus('New link made. The old one stays off.');
    track('demo_step', { step: 'share_link_create', regenerated: true });
    $('#share-copy').focus();
  } else {
    share.revoked = true;
    renderShare();
    shareStatus('Link revoked. Anyone who opens it now sees that it is no longer active.');
    $('#share-revoke').focus();
  }
}

function wireShare() {
  const dlg = $('#share-dialog');
  $('#share-btn').addEventListener('click', (e) => openShare(e.currentTarget));
  $('#share-btn-2').addEventListener('click', (e) => openShare(e.currentTarget));
  dlg.querySelector('[data-share-close]').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) { dlg.close(); return; }
    const dl = e.target.closest('[data-download]');
    if (dl) downloadReady(Number(dl.dataset.download));
  });
  dlg.addEventListener('close', () => shareOpener?.focus?.());
  // Keep Tab inside the panel (showModal makes the page inert; this covers older browsers).
  dlg.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const f = [...dlg.querySelectorAll('button, input:not([type=hidden]), a[href]')].filter((el) => !el.disabled && el.getClientRects().length);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  $('#share-copy').addEventListener('click', copyLink);
  $('#share-revoke').addEventListener('click', toggleRevoke);
  const view = $('#client-view');
  view.addEventListener('change', (e) => { if (e.target.id === 'client-upload') { addUploads(e.target.files); e.target.value = ''; } });
  view.addEventListener('dragover', (e) => {
    const z = e.target.closest('.dropzone');
    if (!z) return;
    e.preventDefault();
    z.classList.add('is-over');
  });
  view.addEventListener('dragleave', (e) => e.target.closest('.dropzone')?.classList.remove('is-over'));
  view.addEventListener('drop', (e) => {
    const z = e.target.closest('.dropzone');
    if (!z) return;
    e.preventDefault();
    z.classList.remove('is-over');
    addUploads(e.dataTransfer?.files || []);
  });
}

// ---------- rules ----------
function ruleLine(r) {
  const op = r.op === 'matches' ? 'matches' : 'contains';
  const val = r.op === 'matches' ? r.value : `“${r.value}”`;
  return `${FIELD_NAMES[r.field]} ${op} <span class="font-mono text-ink">${esc(val)}</span> → <strong class="text-ink">${esc(r.folder)}</strong>`;
}
function renderRules() {
  $('#rules').innerHTML = [...state.rules].sort((a, b) => b.priority - a.priority).map((r) => `
    <li class="rounded-lg border ${r.seeded ? 'border-line' : 'border-manila bg-manila-50/60'} p-3">
      <div class="flex items-center justify-between gap-2">
        <p class="text-sm font-semibold">${esc(r.name)}</p>
        <span class="text-[11px] font-medium text-slate">${r.seeded ? 'Firm rule' : 'New'}</span>
      </div>
      <p class="mt-1 break-all text-xs leading-relaxed text-slate">${ruleLine(r)}</p>
    </li>`).join('');
}

function draftRule() {
  const field = $('#rule-field').value;
  const value = $('#rule-value').value.trim();
  const folder = $('#rule-folder').value;
  const name = field === 'vendor' ? `${value} is always ${folder}` : `${field === 'filename' ? 'Name' : 'Text'} has “${value}” → ${folder}`;
  return { field, op: 'contains', value, folder, name };
}

function renderPreview() {
  const draft = draftRule();
  const box = $('#rule-preview');
  $('#rule-save').disabled = !draft.value;
  if (!draft.value) {
    box.textContent = 'Type something to see which documents this rule would match.';
    return;
  }
  const hits = data.docs.filter((d) => ruleMatch(draft, d) != null);
  if (!hits.length) {
    box.innerHTML = `<strong class="text-ink">Matches 0 documents</strong> in this pile. It will still file future uploads.`;
    return;
  }
  const items = hits.map((d) => {
    const r = resultOf(d.id);
    let effect;
    if (r.method === 'You') effect = `stays in ${esc(r.folder)} (you moved it)`;
    else if (!state.filed.includes(d.id)) effect = `will file in ${esc(draft.folder)}`;
    else if (r.folder === draft.folder) effect = `already in ${esc(r.folder)}`;
    else effect = `${esc(r.folder)} → <strong class="text-ink">${esc(draft.folder)}</strong>`;
    return `<li class="flex flex-wrap justify-between gap-x-2"><span class="break-all font-mono text-xs text-ink">${esc(d.filename)}</span><span class="text-xs">${effect}</span></li>`;
  }).join('');
  box.innerHTML = `<p><strong class="text-ink">Matches ${hits.length} document${hits.length === 1 ? '' : 's'}</strong></p><ul class="mt-1.5 space-y-1">${items}</ul>`;
}

// ---------- actions ----------
function status(text) { $('#demo-status').textContent = text; }

function applyChange(mutate) {
  const before = Object.fromEntries(state.filed.map((id) => [id, { ...resultOf(id) }]));
  mutate();
  recompute();
  const changed = state.filed.filter((id) => before[id].folder !== resultOf(id).folder || before[id].method !== resultOf(id).method);
  const bump = new Set();
  for (const id of changed) { state.flash.add(id); bump.add(before[id].folder); bump.add(resultOf(id).folder); }
  renderAll(bump);
  return changed;
}

function renderAll(bump) {
  renderFolders(bump);
  renderList();
  renderChips();
  renderQueue();
  renderChecklist();
  renderRules();
  renderPreview();
}

function finishSummary() {
  const review = state.filed.filter((id) => resultOf(id).needsReview).length;
  const byRule = state.filed.filter((id) => resultOf(id).method.startsWith('Rule')).length;
  const sum = checklistSummary(checklistItems());
  return `${state.filed.length} files sorted: ${byRule} by your rules, ${state.filed.length - byRule} by the AI. ${review ? `${review} need${review === 1 ? 's' : ''} a look in To check.` : 'Nothing left to check.'} Checklist: ${sum.received} received, ${sum.review} need review, ${sum.missing} missing.`;
}

async function sortPile() {
  if (state.sorting || state.sorted) return;
  const token = ++runToken;
  if (!demoStarted) {
    demoStarted = true;
    startedAt = Date.now();
    hit(COUNTER_KEYS.demoStart);
    track('demo_start', { files: data.docs.length });
  }
  step('drop_pile', { files: data.docs.length });
  state.sorting = true;
  $('#sort-btn').disabled = true;
  $('#sort-btn').textContent = 'Sorting…';
  $('#reset-btn').disabled = false;
  $('#filed').hidden = false;
  status('Sorting 13 files…');
  recompute();
  const quick = reduceMotion();
  const landings = [];
  let left = data.docs.length;

  for (const doc of data.docs) {
    if (token !== runToken) return;
    const card = document.querySelector(`.pile-card[data-id="${doc.id}"]`);
    const folder = resultOf(doc.id).folder;
    const tile = document.querySelector(`.folder-tile[data-folder="${CSS.escape(folder)}"]`);
    const land = () => {
      if (token !== runToken) return;
      state.filed.push(doc.id);
      state.rowIn.add(doc.id);
      $('#pile-count').textContent = --left;
      renderFolders(new Set([resultOf(doc.id).folder]));
      renderList();
      renderQueue();
      renderChecklist();
    };
    if (quick || !card || !tile) {
      card?.classList.add('is-leaving');
      land();
      await sleep(quick ? 40 : STAGGER);
      continue;
    }
    const from = card.getBoundingClientRect();
    const to = tile.getBoundingClientRect();
    const flyer = card.cloneNode(true);
    flyer.classList.add('flyer');
    Object.assign(flyer.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, margin: 0 });
    flyer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(flyer);
    card.classList.add('is-leaving');
    card.style.visibility = 'hidden';
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      flyer.style.transform = `translate(${dx}px, ${dy}px) scale(0.22) rotate(-4deg)`;
      flyer.style.opacity = '0.15';
    }));
    landings.push(sleep(FLIGHT - 40).then(() => { flyer.remove(); land(); }));
    await sleep(STAGGER);
  }
  await Promise.all(landings);
  if (token !== runToken) return;
  state.sorting = false;
  state.sorted = true;
  $('#pile').hidden = true;
  $('#sort-btn').textContent = 'Sorted';
  renderAll();
  status(finishSummary());
  {
    const items = checklistItems();
    step('sorted', {
      by_rule: state.filed.filter((id) => resultOf(id).method?.startsWith?.('Rule')).length,
      needs_review: state.filed.filter((id) => resultOf(id).needsReview).length,
      missing: items.filter((i) => i.status === 'missing').length,
    });
  }
  checklistSeen();
  $('#jump-queue').hidden = !state.filed.some((id) => resultOf(id).needsReview);
  $('#jumps').hidden = false;
  {
    // Point first-time visitors (on a phone especially) at the records.
    const example = data.docs.find((d) => d.record?.docType === 'W-2')?.record?.autoName || data.docs[0]?.record?.autoName;
    $('#records-cue-text').textContent = `${state.filed.length} records with auto-names, like ${example}.`;
    renderList();
  }
}

function reset() {
  runToken++;
  if ($('#share-dialog').open) $('#share-dialog').close();
  share.revoked = false;
  share.uploads = [];
  document.querySelectorAll('.flyer').forEach((el) => el.remove());
  freshState();
  recompute();
  $('#pile').hidden = false;
  $('#filed').hidden = true;
  $('#search').value = '';
  $('#rule-value').value = '';
  $('#sort-btn').disabled = false;
  $('#sort-btn').textContent = 'Sort the pile';
  $('#reset-btn').disabled = true;
  $('#jump-queue').hidden = true;
  $('#jumps').hidden = true;
  renderPile();
  renderAll();
  status('Reset. The pile is back, with only the three firm rules.');
}

function saveRule(e) {
  e.preventDefault();
  const draft = draftRule();
  if (!draft.value) return;
  state.userRuleCount++;
  const rule = { ...draft, id: `u${state.userRuleCount}`, priority: 500 + state.userRuleCount, seeded: false };
  const changed = applyChange(() => state.rules.push(rule));
  hit(COUNTER_KEYS.demoRuleAdded);
  $('#rule-value').value = '';
  renderPreview();
  $('#reset-btn').disabled = false;
  const moved = changed.map((id) => `${docById(id).filename} → ${resultOf(id).folder}`);
  status(`Rule “${rule.name}” saved. ${moved.length ? `Re-filed ${moved.length}: ${moved.join(', ')}.` : 'No filed documents needed to move.'} It's also a saved filter above the list.`);
}

// ---------- events ----------
function wire() {
  $('#sort-btn').addEventListener('click', sortPile);
  $('#reset-btn').addEventListener('click', reset);
  $('#filed').addEventListener('click', (e) => {
    const v = e.target.closest('[data-view]');
    if (!v) return;
    state.view = v.dataset.view;
    if (state.view === 'records') step('record_open', { via: 'records_view' });
    renderList();
  });
  $('#records-cue-btn').addEventListener('click', () => {
    state.view = 'records';
    step('record_open', { via: 'records_cue' });
    renderList();
    document.querySelector('[data-view="records"]')?.focus();
  });
  $('#search').addEventListener('input', (e) => { state.query = e.target.value; renderList(); });
  $('#clear-filters').addEventListener('click', () => {
    state.query = ''; state.folderFilter = null; state.ruleFilter = null;
    $('#search').value = '';
    renderFolders(); renderChips(); renderList();
  });
  $('#folders').addEventListener('click', (e) => {
    const b = e.target.closest('[data-folder]');
    if (!b || !state.sorted) return;
    state.folderFilter = state.folderFilter === b.dataset.folder ? null : b.dataset.folder;
    renderFolders(); renderList();
    document.querySelector(`.folder-tile[data-folder="${CSS.escape(b.dataset.folder)}"]`)?.focus();
  });
  $('#rule-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rule]');
    if (!b) return;
    state.ruleFilter = state.ruleFilter === b.dataset.rule ? null : b.dataset.rule;
    renderChips(); renderList();
    document.querySelector(`[data-rule="${b.dataset.rule}"]`)?.focus();
  });
  $('#queue').addEventListener('click', (e) => {
    const keep = e.target.closest('[data-keep]');
    const toggle = e.target.closest('[data-move-toggle]');
    const move = e.target.closest('[data-move]');
    if (keep) {
      const id = keep.dataset.keep;
      const folder = resultOf(id).folder;
      applyChange(() => { state.overrides[id] = { folder, kept: true }; });
      state.flash.add(id); renderList();
      const item = checklistItems().find((i) => i.docs.some((d) => d.id === id));
      status(`Kept ${docById(id).filename} in ${folder}. Marked as checked by you.${item ? ` Checklist: “${item.label}” is now ${STATUS[item.status].word}.` : ''}`);
      focusQueue();
    } else if (toggle) {
      const id = toggle.dataset.moveToggle;
      state.moving = state.moving === id ? null : id;
      renderQueue();
      (state.moving ? $(`#move-select-${id}`) : document.querySelector(`[data-move-toggle="${id}"]`))?.focus();
    } else if (move) {
      const id = move.dataset.move;
      const folder = $(`#move-select-${id}`).value;
      state.moving = null;
      applyChange(() => { state.overrides[id] = { folder, kept: false }; });
      status(`Moved ${docById(id).filename} to ${folder}. Your move sticks: rules and the AI won't move it back.`);
      focusQueue();
    }
  });
  for (const id of ['#rule-field', '#rule-value', '#rule-folder']) $(id).addEventListener('input', renderPreview);
  $('#rule-form').addEventListener('submit', saveRule);
}

function focusQueue() {
  const next = document.querySelector('#queue [data-keep]');
  (next || $('#queue-title')).focus?.();
  if (!next) { $('#queue-title').setAttribute('tabindex', '-1'); $('#queue-title').focus(); }
}

async function init() {
  try {
    const res = await fetch('data/demo.json');
    data = await res.json();
  } catch {
    status('The sample data did not load. Please refresh the page.');
    return;
  }
  seededRules = data.rules;
  $('#rule-folder').innerHTML = data.folders.map((f) => `<option${f === 'Expenses' ? ' selected' : ''}>${esc(f)}</option>`).join('');
  freshState();
  recompute();
  renderPile();
  renderAll();
  wire();
  wireShare();
  watchChecklist();
}

/** The checklist step: the sorted checklist is actually on screen. */
let checklistVisible = false;
function checklistSeen() {
  if (!state.sorted || !checklistVisible) return;
  const items = checklistItems();
  step('checklist', {
    received: items.filter((i) => i.status === 'received').length,
    needs_review: items.filter((i) => i.status === 'review').length,
    missing: items.filter((i) => i.status === 'missing').length,
  });
}

function watchChecklist() {
  const card = $('#checklist-card');
  if (!card || !('IntersectionObserver' in window)) return;
  new IntersectionObserver((entries) => {
    checklistVisible = entries.some((e) => e.isIntersecting);
    checklistSeen();
  }, { threshold: 0.4 }).observe(card);
}

init();
