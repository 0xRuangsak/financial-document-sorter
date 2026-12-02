// Tiny inline thumbnails, one per kind of document. Decorative only.
const W = 'viewBox="0 0 36 46" width="36" height="46" aria-hidden="true" focusable="false"';
const page = (inner, fill = '#fff') =>
  `<svg ${W}><rect x="1" y="1" width="34" height="44" rx="3" fill="${fill}" stroke="#C9CFD6"/>${inner}</svg>`;
const lines = (y0, n, w = 22, x = 6) =>
  Array.from({ length: n }, (_, i) => `<rect x="${x}" y="${y0 + i * 5}" width="${i % 3 === 2 ? w - 8 : w}" height="2" rx="1" fill="#D5DAE0"/>`).join('');

export const THUMBS = {
  form: page(`<rect x="5" y="5" width="12" height="7" rx="1" fill="#B91C1C" opacity=".85"/><rect x="19" y="6" width="12" height="2" rx="1" fill="#D5DAE0"/><rect x="19" y="10" width="9" height="2" rx="1" fill="#D5DAE0"/>
    <g stroke="#C9CFD6" fill="none"><rect x="5" y="16" width="12" height="7"/><rect x="19" y="16" width="12" height="7"/><rect x="5" y="25" width="12" height="7"/><rect x="19" y="25" width="12" height="7"/></g>${lines(36, 2, 24)}`),
  statement: page(`<rect x="5" y="5" width="14" height="3" rx="1" fill="#0F766E"/>${lines(12, 1, 16)}
    <g fill="#E2E5E9">${Array.from({ length: 6 }, (_, i) => `<rect x="5" y="${18 + i * 4}" width="26" height="2.4" rx="1" ${i % 2 ? 'fill="#EEF0F2"' : ''}/>`).join('')}</g><rect x="20" y="41" width="11" height="2" rx="1" fill="#0B1F33" opacity=".5"/>`),
  receipt: `<svg ${W}><path d="M8 1h20v40l-2.5 3-2.5-3-2.5 3-2.5-3-2.5 3-2.5-3-2.5 3L8 41z" fill="#fff" stroke="#C9CFD6"/><rect x="12" y="5" width="12" height="2.5" rx="1" fill="#0B1F33" opacity=".55"/>${lines(11, 5, 14, 11)}<rect x="11" y="36" width="14" height="2.5" rx="1" fill="#0B1F33" opacity=".55"/></svg>`,
  invoice: page(`<rect x="5" y="5" width="15" height="4" rx="1" fill="#0F766E"/>${lines(13, 2, 12)}${lines(13, 2, 8, 23)}<rect x="5" y="24" width="26" height="1" fill="#C9CFD6"/>${lines(28, 2, 26, 5)}<rect x="19" y="38" width="12" height="3" rx="1" fill="#0B1F33" opacity=".6"/>`),
  table: page(`<rect x="5" y="5" width="18" height="3" rx="1" fill="#4B5B6B" opacity=".6"/><g stroke="#D5DAE0"><path d="M5 13h26M5 18h26M5 23h26M5 28h26M5 33h26M5 38h26"/><path d="M15 13v25M24 13v25"/></g>`),
  sheet: page(`<rect x="1" y="1" width="34" height="8" rx="3" fill="#15803D" opacity=".85"/><text x="18" y="7.4" text-anchor="middle" font-size="5.5" font-family="Inter,Arial" font-weight="700" fill="#fff">XLSX</text><g stroke="#B7DCC3"><path d="M5 14h26M5 19h26M5 24h26M5 29h26M5 34h26M5 39h26"/><path d="M12 14v25M21 14v25"/></g>`),
  text: page(`<text x="6" y="10" font-size="5.5" font-family="JetBrains Mono,monospace" font-weight="700" fill="#4B5B6B">TXT</text>${lines(15, 5, 24)}`, '#FFFDF6'),
  pdf: page(`<rect x="5" y="5" width="14" height="3" rx="1" fill="#4B5B6B" opacity=".6"/>${lines(12, 6, 24)}<rect x="5" y="40" width="10" height="2" rx="1" fill="#0F766E"/>`),
};

/** The phone photo: a crumpled receipt on a wooden table, as CSS. */
export const PHOTO_THUMB = `<span class="photo-thumb relative block h-[46px] w-[36px] overflow-hidden rounded-[3px]" aria-hidden="true">
  <span class="paper absolute left-[7px] top-[5px] block h-[40px] w-[22px]">
    <span class="absolute left-[4px] top-[5px] block h-[2px] w-[12px] rounded bg-ink/40"></span>
    <span class="absolute left-[4px] top-[11px] block h-[1.5px] w-[14px] rounded bg-ink/20"></span>
    <span class="absolute left-[4px] top-[15px] block h-[1.5px] w-[10px] rounded bg-ink/20"></span>
    <span class="absolute left-[4px] top-[19px] block h-[1.5px] w-[13px] rounded bg-ink/20"></span>
    <span class="absolute left-[4px] top-[27px] block h-[2px] w-[9px] rounded bg-ink/15"></span>
  </span>
  <span class="absolute inset-0 block bg-gradient-to-br from-white/25 via-transparent to-black/25"></span>
</span>`;

export function thumb(kind) {
  return kind === 'photo' ? PHOTO_THUMB : (THUMBS[kind] || THUMBS.pdf);
}
