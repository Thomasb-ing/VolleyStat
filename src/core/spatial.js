import { requireValid } from './rotation.js';

/** Rows in screen order. X starts at the viewer's left, Y runs away from the net. */
export const zoneRows = [[1, 6, 5], [2, 3, 4], [4, 3, 2], [5, 6, 1]];

/** @typedef {{x:number,y:number}} Point
 * @typedef {{side:'home'|'away',zone:number|null,x?:number,y?:number,out?:boolean}} CourtSelection
 */

/** @param {'home'|'away'} side @param {Point} position @returns {number|null} */
export function zoneAt(side, { x, y }) {
  requireValid(['home', 'away'].includes(side) && Number.isFinite(x) && Number.isFinite(y) && y >= 0,
    'Coordonnées du terrain incorrectes.');
  if (x < 0 || x > 9 || y > 9) return null;
  const row = side === 'home' ? (y < 3 ? 2 : 3) : (y < 3 ? 1 : 0);
  return zoneRows[row][Math.min(2, Math.floor(x / 3))];
}

/** No coordinates are manufactured for a keyboard zone or a generic out. */
export function coordinates(point) {
  return point?.x == null && point?.y == null ? null : { x: point.x, y: point.y };
}

/** @param {CourtSelection} selection @param {boolean} [allowOut] */
export function validateSelection(selection, allowOut = false) {
  const { side, zone, out } = selection;
  requireValid(out == null || out === true, 'Sortie incorrecte.');
  requireValid(['home', 'away'].includes(side) && (out === true ? allowOut && zone === null :
    Number.isInteger(zone) && zone >= 1 && zone <= 6), 'Zone ou camp incorrect.');
  const point = coordinates(selection);
  if (point) requireValid(zoneAt(side, point) === zone, 'Position incompatible avec la zone.');
}

// Optional extension: replay must preserve the exact shape of previous archives.
const positionKeys = ['originPosition', 'targetPosition', 'landingPosition', 'landingSide', 'targetOut', 'observedZone', 'observedSide'];

/** @param {import('./events.js').EventInput} input */
export function spatialFields(input) {
  if (!positionKeys.some(key => Object.hasOwn(input, key))) return {};
  const { originPosition, targetPosition, targetOut, landingPosition, observedPosition } = input;
  requireValid(targetOut == null || targetOut === true, 'Sortie incorrecte.');
  if (originPosition) validateSelection({ ...coordinates(originPosition), side: input.originSide, zone: input.originZone });
  if (targetPosition || targetOut) validateSelection({ ...coordinates(targetPosition), out: targetOut,
    side: input.targetSide, zone: input.targetZone }, true);
  if (landingPosition) validateSelection({ ...coordinates(landingPosition), side: 'home', zone: input.landingZone });
  for (const point of [originPosition, targetPosition, landingPosition]) {
    requireValid(point == null || coordinates(point), 'Position incomplète.');
  }
  const observedSide = observedPosition ? input.teamId : null;
  const observedZone = observedPosition ? zoneAt(observedSide, observedPosition) : null;
  return { originPosition: coordinates(originPosition), targetPosition: coordinates(targetPosition),
    landingPosition: coordinates(landingPosition), landingSide: input.landingZone == null ? null : 'home',
    targetOut: targetOut ?? null, observedSide, observedZone };
}

/** Never carry precise coordinates over to a different zone in the correction form. */
export function reviseSpatial(previous, candidate, patch) {
  if (!positionKeys.some(key => Object.hasOwn(candidate, key))) return;
  for (const prefix of ['origin', 'target', 'landing']) {
    const key = prefix + 'Position';
    if (Object.hasOwn(patch, key)) continue;
    if (candidate[prefix + 'Zone'] !== previous[prefix + 'Zone'] ||
        candidate[prefix + 'Side'] !== previous[prefix + 'Side'] ||
        (prefix === 'target' && candidate.targetOut !== previous.targetOut)) {
      candidate[key] = null;
      if (prefix === 'target' && !Object.hasOwn(patch, 'targetOut')) candidate.targetOut = null;
    }
  }
}
