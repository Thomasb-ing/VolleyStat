// Local vector symbols. Geometry is static and never includes match data.
const paths = {
  check: '<path d="m5 12 4 4L19 6"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/>',
  ball: '<circle cx="12" cy="12" r="10"/><path d="M12 12Q10 7 12 2M12 12Q17 12 20.7 17M12 12Q9 17 3.3 17M7 3.5Q5 9 8.5 15.4M21.5 9Q17 5 11 6M10 21.7Q16 20 17.1 13.4"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8"/>',
  expand: '<path d="M3 9V4a1 1 0 0 1 1-1h5M15 3h5a1 1 0 0 1 1 1v5M21 15v5a1 1 0 0 1-1 1h-5M9 21H4a1 1 0 0 1-1-1v-5"/>',
  collapse: '<path d="M3 9h6V3M15 3v6h6M21 15h-6v6M9 21v-6H3"/>',
  bolt: '<path d="M13.5 2 4 14h7l-.5 8L20 10h-7z"/>',
  pointer: '<path d="m4 3 6 18 2.7-7.3L20 11zM13 14l6 6"/>',
  history: '<path d="M3 11a9 9 0 1 1 2.3 7M3 5v6h6M12 7v5l3 2"/>',
  undo: '<path d="m9 4-6 6 6 6M4 10h11a6 6 0 0 1 6 6v3"/>',
  plus: '<circle cx="12" cy="12" r="9.5"/><path d="M8 12h8M12 8v8"/>',
  minus: '<circle cx="12" cy="12" r="9.5"/><path d="M8 12h8"/>',
  close: '<path d="M6 6l12 12M6 18 18 6"/>',
  serve: '<circle cx="16" cy="8" r="5"/><path d="M8 6h-4M7 10H2M10 14l-6 6M14 16l-3 3"/>',
  receive: '<circle cx="9" cy="5.5" r="3"/><path d="M3 20l18-7M10 11l4 4 1-6"/>',
  set: '<path d="m4 12 8-8 8 8M4 20l8-8 8 8"/>',
  attack: '<path d="M4 4l16 16M20 9v11H9M3 10l5 5M10 3l4 4"/>',
  dig: '<path d="m12 2 8 3v6q0 7-8 11-8-4-8-11V5z"/>',
  block: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 15h18M12 4v5M8 9v6M16 9v6M12 15v5"/>',
  free: '<path d="M3 17Q6 0 20 11M20 5v6h-6"/><circle cx="18" cy="18" r="3"/>',
  fault: '<path d="M5 22V4q4-3 8-1t7 0v11q-3 2-7 0t-8 1"/>',
};

/** @param {string} name @returns {SVGElement} */
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = paths[name];
  return svg;
}
