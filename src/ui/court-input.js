import { destinationSide, isSpatialMode, pickLocation, pickPlayer, pickPosition, pickZone, spatialSide } from '../core/action-draft.js';
import { screenToCourt } from './coordinates.js';
import { alignMarkers, paintObservation, paintZones } from './court.js';

/** Single selection path, independent of input device. The rendered mode determines hit priority.
 * @param {SVGSVGElement} svg */
export function initCourtInput(svg, { update, notify, announce, out, erase }) {
  let draft, players, markers, mode, cursor, pending;
  function apply(select) {
    if (mode === 'VIEW_ONLY') return;
    try { update(select(), draft.activeField); }
    catch (error) { notify(error.message); }
  }
  function selectPlayer(index) {
    if (index >= 0 && !isSpatialMode(mode)) apply(() => pickPlayer(draft, players[index].id));
  }
  function selectSpace(event) {
    apply(() => {
      const { side, x, y } = screenToCourt(svg, event);
      return pickPosition(draft, side, { x, y });
    });
  }
  out.onclick = () => apply(() => pickLocation(draft, { side: destinationSide(draft), zone: null, out: true }));
  erase.onclick = () => apply(() => pickLocation(draft, null));

  // Commit on release. Scrolling, dragging, cancellation and synthetic compatibility clicks
  // must not toggle a blocker twice. Capture is optional for synthetic test events.
  svg.addEventListener('pointerdown', event => {
    if (event.button !== 0 || mode === 'VIEW_ONLY') return;
    if (pending) { pending = null; return; }
    const index = markers.indexOf(event.target.closest('.player'));
    if (!isSpatialMode(mode) && index < 0) return;
    pending = { id: event.pointerId, x: event.clientX, y: event.clientY, index, draft };
    if (event.isTrusted) svg.setPointerCapture?.(event.pointerId);
  });
  svg.addEventListener('pointermove', event => {
    if (pending?.id === event.pointerId && Math.hypot(event.clientX - pending.x, event.clientY - pending.y) > 12) pending = null;
  });
  for (const name of ['pointercancel', 'lostpointercapture']) {
    svg.addEventListener(name, event => { if (pending?.id === event.pointerId) pending = null; });
  }
  svg.addEventListener('pointerup', event => {
    if (!pending || event.pointerId !== pending.id) return;
    const start = pending;
    pending = null;
    if (start.draft !== draft || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) return;
    if (isSpatialMode(mode)) selectSpace(event);
    else selectPlayer(start.index);
  });

  function selectZone(area) {
    if (!area || area.getAttribute('tabindex') !== '0' || !isSpatialMode(mode)) return;
    apply(() => cursor ? pickPosition(draft, draft.teamId, cursor) :
      pickZone(draft, area.dataset.side, Number(area.dataset.zoneNumber)));
  }
  svg.addEventListener('click', event => {
    if (event.detail || event.pointerType) return;
    // Accessible activation has no pointer location. Keep a zone-only observation.
    if (isSpatialMode(mode)) selectZone(event.target.closest('.zone-button'));
    else selectPlayer(markers.indexOf(event.target.closest('.player')));
  });
  svg.addEventListener('focusout', () => {
    if (cursor) {
      cursor = null;
      paintObservation(svg, draft.observedPosition, draft.teamId);
    }
  });
  function moveCursor(key) {
    if (mode !== 'SELECT_OBSERVED_POSITION') return false;
    if (!svg.contains(document.activeElement)) focus();
    const point = cursor ?? draft.observedPosition ?? { x: 4.5, y: 4.5 };
    const dx = Number(key === 'ArrowRight') - Number(key === 'ArrowLeft');
    const dy = Number(key === 'ArrowDown') - Number(key === 'ArrowUp');
    const step = n => Math.max(0, Math.min(9, Math.round(n * 10) / 10));
    cursor = { x: step(point.x + dx / 10), y: step(point.y + (draft.teamId === 'away' ? -dy : dy) / 10) };
    paintObservation(svg, cursor, draft.teamId);
    announce(cursor.x + ' × ' + cursor.y + ' m');
    return true;
  }
  svg.addEventListener('keydown', event => {
    const index = markers.indexOf(event.target.closest('.player'));
    const area = event.target.closest('.zone-button');
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (event.repeat) return;
      if (index >= 0) selectPlayer(index);
      else selectZone(area);
      if (event.target === document.activeElement && event.target.getAttribute('tabindex') === '-1') focus();
    } else if (Object.hasOwn(offsets, event.key)) {
      if (index >= 0 && !isSpatialMode(mode)) {
        event.preventDefault();
        markers[(index + offsets[event.key] + markers.length) % markers.length].focus();
      } else if (area && mode === 'SELECT_OBSERVED_POSITION') {
        event.preventDefault();
        moveCursor(event.key);
      }
    }
  });

  function paint() {
    if (!markers?.length || !svg.getBoundingClientRect().width) return;
    alignMarkers(svg, markers, players);
    const pass = draft.actionType === 'SET' && draft.actorId && draft.recipientId ?
      [draft.actorId, draft.recipientId].map(id => markers.find(marker => marker.dataset.player === id)) : null;
    paintZones(svg, { origin: draft.origin, destination: draft.destination,
      landing: draft.landingZone && { side: 'home', zone: draft.landingZone, ...draft.landingPosition } }, pass);
    paintObservation(svg, cursor ?? draft.observedPosition, draft.teamId);
  }


  function render(next, people, elements, suggestion, closed) {
    if (draft !== next || markers !== elements) cursor = pending = null;
    draft = next;
    players = people;
    markers = elements;
    mode = closed ? 'VIEW_ONLY' : draft.interactionMode;
    const spatial = isSpatialMode(mode);
    svg.dataset.mode = mode;
    svg.classList.toggle('spatial', spatial);
    const side = spatialSide(draft);
    for (const area of svg.querySelectorAll('.zone-button')) {
      const enabled = spatial && (!side || side === area.dataset.side);
      area.setAttribute('tabindex', enabled ? 0 : -1);
      area.setAttribute('aria-disabled', !enabled);
    }
    markers.forEach((marker, index) => {
      const { id } = players[index];
      const participant = Boolean(draft.blockerIds?.includes(id));
      const recipient = id === draft.recipientId;
      const contact = id === draft.touchedBy || id === draft.blockTouchId;
      marker.setAttribute('tabindex', spatial || mode === 'VIEW_ONLY' ? -1 : 0);
      marker.setAttribute('aria-disabled', spatial || mode === 'VIEW_ONLY');
      marker.setAttribute('aria-pressed', participant || id === draft.actorId || recipient || contact);
      marker.classList.toggle('actor', id === draft.actorId);
      marker.classList.toggle('recipient', recipient);
      marker.classList.toggle('participant', participant);
      marker.classList.toggle('contact', contact);
      marker.classList.toggle('suggested', suggestion?.id === id && mode === 'SELECT_ACTOR');
    });
    out.hidden = mode !== 'SELECT_DESTINATION';
    erase.hidden = !spatial || !(draft.activeField === 'landing' ? draft.landingZone : draft[draft.activeField]);
    paint();
  }
  function focus() {
    if (mode === 'VIEW_ONLY') return;
    const target = isSpatialMode(mode) ? svg.querySelector('.zone-button[tabindex="0"]') :
      svg.querySelector('.suggested') ?? markers[0];
    target?.focus();
  }
  return { render, focus, moveCursor, selectPlayer, paint };
}
