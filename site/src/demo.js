// In-browser demo: sorts a fictional client's pile with precomputed data.
import { COUNTER_KEYS } from './config.js';
import { hit } from './counter.js';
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
let runToken = 0;
const state = {};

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
  const hay = [doc.filename, doc.vendor, doc.type, doc.text, r.folder, r.method].join(' ').toLowerCase();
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
  renderRules();
  renderPreview();
}

function finishSummary() {
  const review = state.filed.filter((id) => resultOf(id).needsReview).length;
  const byRule = state.filed.filter((id) => resultOf(id).method.startsWith('Rule')).length;
  return `${state.filed.length} files sorted: ${byRule} by your rules, ${state.filed.length - byRule} by the AI. ${review ? `${review} need${review === 1 ? 's' : ''} a look in To check.` : 'Nothing left to check.'}`;
}

async function sortPile() {
  if (state.sorting || state.sorted) return;
  const token = ++runToken;
  if (!demoStarted) { demoStarted = true; hit(COUNTER_KEYS.demoStart); }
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
  $('#jump-queue').hidden = !state.filed.some((id) => resultOf(id).needsReview);
}

function reset() {
  runToken++;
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
      status(`Kept ${docById(id).filename} in ${folder}. Marked as checked by you.`);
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
}

init();
