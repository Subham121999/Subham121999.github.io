const shapes = {
  volume: '<path d="M11 4 5.5 9H2v6h3.5l5.5 5zM15 8a5 5 0 0 1 0 8m3-11a9 9 0 0 1 0 14"/>',
  mute: '<path d="M11 4 5.5 9H2v6h3.5l5.5 5zM16 9l6 6m0-6-6 6"/>',
  book: '<path d="M12 6C9 4 5 4 2 4.5v14c3-.5 7-.5 10 1.5 3-2 7-2 10-1.5v-14C19 4 15 4 12 6Zm0 0v14"/>',
  film: '<rect x="2" y="4" width="20" height="16" rx="2.5"/><path d="M6.5 4v16m11-16v16M2 9h4.5M2 15h4.5m11-6H22m-4.5 6H22M7 12h10"/>',
  shield: '<path d="M12 2 3.5 5.5V11c0 5 3.6 8.9 8.5 11 4.9-2.1 8.5-6 8.5-11V5.5L12 2Z"/><path d="m8.5 11.5 2.5 2.6 4.8-5"/>',
  settings: '<path d="m10 2-1 2.5-2 .94-2.56-.29-2.04 3.6 1.6 2v2.5l-1.6 2 2.04 3.6L7 18.56l2 .94 1 2.5h4l1-2.5 2-.94 2.56.29 2.04-3.6-1.6-2v-2.5l1.6-2-2.04-3.6-2.56.29-2-.94L14 2Z"/><circle cx="12" cy="12" r="3.4"/>',
  video: '<rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 5-3a.65.65 0 0 1 1 .5v9a.65.65 0 0 1-1 .5l-5-3Z"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="3"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v1a7 7 0 0 0 14 0v-1m-7 8v4"/>',
  micOff: '<path d="m2 2 20 20M9 5a3 3 0 0 1 6 0v5m-6-1v3a3 3 0 0 0 4.9 2.3M5 10v1a7 7 0 0 0 11.8 5.1M19 10v1q0 1.2-.4 2.3M12 18v4"/>',
  swap: '<path d="M2 9V7.5A2 2 0 0 1 4 5.5h3.5L9 3h6l1.5 2.5H20a2 2 0 0 1 2 2V9M2 16v2.5a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V16"/><path d="M8 11a4.5 4.5 0 0 1 8-1l1 1m0-3v3h-3m2 4a4.5 4.5 0 0 1-8 1l-1-1m0 3v-3h3"/>',
  hand: '<path d="M6 13V6a1.6 1.6 0 0 1 3.2 0v5-7a1.6 1.6 0 1 1 3.2 0v7-5.8a1.6 1.6 0 0 1 3.2 0v6.6V8A1.6 1.6 0 1 1 19 8v6a7.5 7.5 0 0 1-7.5 7.5c-3.3 0-5.4-2-6.8-4.2L2.3 13c-1.2-2 1.2-3.6 2.5-1.9L8 15"/>',
  sliders: '<path d="M3 5h4m4 0h10M3 12h10m4 0h4M3 19h5m4 0h9"/><circle cx="9" cy="5" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="19" r="2"/>',
  reset: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6"/>',
  expand: '<path d="M3 9V4a1 1 0 0 1 1-1h5m6 0h5a1 1 0 0 1 1 1v5m0 6v5a1 1 0 0 1-1 1h-5m-6 0H4a1 1 0 0 1-1-1v-5"/>',
  collapse: '<path d="M3 9h6V3m6 0v6h6m0 6h-6v6m-6 0v-6H3"/>',
  ratio: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h3m-3 0v3m12 0v3h-3"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  play: '<path fill="currentColor" stroke="none" d="M5 4.4a1.7 1.7 0 0 1 2.6-1.5l13 7.6a1.7 1.7 0 0 1 0 3l-13 7.6A1.7 1.7 0 0 1 5 19.6Z"/>',
  x: '<path d="M6 6 18 18M6 18 18 6"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7"/>',
  share: '<path d="M12 15V2m-5 5 5-5 5 5M5 11H3v10h18V11h-2"/>',
  download: '<path d="M12 2v13m-5-5 5 5 5-5M3 15v6h18v-6"/>'
};
export function icon(el,name){
  el.dataset.icon=name;
  el.setAttribute('aria-hidden','true');
  el.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+shapes[name]+'</svg>';
}
for (const el of document.querySelectorAll('i[data-icon]')) icon(el,el.dataset.icon);
