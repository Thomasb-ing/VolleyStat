import { validPoint, validPolygon } from './geometry.js';
import { roleNames } from '../core/rotation.js';

/** @typedef {{x:number,y:number}} Point Coordinates in metres from the net. */
/** @typedef {import('../core/rotation.js').Role} Role */
/** @typedef {ReturnType<typeof import('../core/rotation.js').onCourt>} Court */
/**
 * @typedef {object} ReceivePlan
 * @property {Record<Role,Point>} positions At service contact.
 * @property {Role[]} receivers Roles responsible for the polygons.
 * @property {Role} fallback Third receiver without a libero.
 * @property {Partial<Record<Role,Point[]>>} zones
 * @property {Point} setterTarget
 * @property {Record<Exclude<Role,'SETTER'>,Point>} movements Destinations after service.
 * @property {Record<Role,Point>} attack
 */
/** @typedef {{version:1,system:'5-1',kind:'example'|'custom',referenceOrder?:Role[],rotations:Record<string,ReceivePlan>}} Playbook */

export const rotationKeys = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'];

function checkPlan(ok, message) {
  if (!ok) throw new Error(message);
}

/** Validate an entire file before replacing a saved plan. @returns {Playbook} */
export function validatePlaybook(data) {
  checkPlan(data?.version === 1 && data.system === '5-1' && ['example', 'custom'].includes(data.kind),
    'Format attendu · réception 5-1, version 1.');
  for (const key of rotationKeys) {
    const plan = data.rotations?.[key];
    checkPlan(plan, `${key} manquante.`);
    const { positions, attack, movements, setterTarget, receivers, fallback, zones } = plan;
    for (const role of roleNames) {
      checkPlan(validPoint(positions?.[role]) && validPoint(attack?.[role]) &&
        validPoint(role === 'SETTER' ? setterTarget : movements?.[role]),
      `${key} · Coordonnées de ${role} absentes ou hors du terrain (0 à 9 m).`);
    }
    checkPlan(Array.isArray(receivers) && receivers.length === 3 && new Set(receivers).size === 3 &&
      receivers.includes('LIBERO') && receivers.every(role => roleNames.includes(role)) &&
      roleNames.includes(fallback) && !receivers.includes(fallback), `${key} · Réceptionneurs ou alternative sans libéro incorrects.`);
    for (const role of receivers) {
      checkPlan(validPolygon(zones?.[role]), `${key} · Polygone incorrect pour ${role}.`);
    }
  }
  return data;
}

/** Compare marker centres only. Never infer a referee decision from feet we cannot see.
 * @param {{post:number,position:Point}[]} players @returns {string[]} */
export function alignmentHints(players) {
  const at = post => players.find(item => item.post === post).position;
  const hints = [];
  for (const [left, right] of [[4, 3], [3, 2], [5, 6], [6, 1]]) {
    if (at(left).x > at(right).x) hints.push(`poste ${left} à gauche du ${right}`);
  }
  for (const [front, back] of [[4, 5], [3, 6], [2, 1]]) {
    if (at(front).y > at(back).y) hints.push(`poste ${front} devant le ${back}`);
  }
  return hints;
}

/** @param {ReceivePlan} plan @param {'reception'|'movement'|'attack'} phase @param {Role} role */
export function placement(plan, phase, role) {
  if (phase === 'reception') return plan.positions[role];
  if (phase === 'attack') return plan.attack[role];
  if (phase === 'movement') return role === 'SETTER' ? plan.setterTarget : plan.movements[role];
  throw new Error('Phase tactique inconnue.');
}

/**
 * Resolve actual personnel, never change the slots or infer a substitution.
 * @param {Court} court
 * @param {'reception'|'movement'|'attack'} phase
 * @param {Playbook} book
 */
export function formation(court, phase, book) {
  const active = new Set(court.map(item => item.player.id));
  const order = new Set(court.map(item => item.regular.role));
  checkPlan(court.length === 6 && active.size === 6 && order.size === 6 && !order.has('LIBERO'),
    'Cette composition ne présente pas les six rôles distincts du 5-1. Vue par postes.');
  const setter = court.find(item => item.regular.role === 'SETTER');
  const key = 'P' + setter.post;
  const plan = book.rotations[key];
  const libero = court.find(item => item.player.role === 'LIBERO');
  const players = court.map(({ post, row, regular, player }) => {
    // When the libero covers a different slot, keep that slot's physical reference.
    const tacticalRole = player.role === 'LIBERO' && regular.role !== plan.fallback ? regular.role : player.role;
    return { ...player, post, row, tacticalRole, position: placement(plan, phase, tacticalRole),
      destination: placement(plan, 'movement', tacticalRole) };
  });
  const zones = plan.receivers.map(role => {
    // A libero replacing a designated hitter covers that hitter's zone.
    // The fallback then retains the third zone, just as when no libero plays.
    const coversReceiver = libero && plan.receivers.includes(libero.regular.role);
    let ownerRole = role;
    if (role === 'LIBERO' && (!libero || coversReceiver)) ownerRole = plan.fallback;
    if (role === libero?.regular.role) ownerRole = 'LIBERO';
    const owner = players.find(p => p.role === ownerRole);
    checkPlan(owner, 'Impossible d’attribuer les zones de réception.');
    return { role, playerId: owner.id, number: owner.number, points: plan.zones[role] };
  });
  checkPlan(new Set(zones.map(zone => zone.playerId)).size === 3, 'Trois réceptionneurs distincts sont nécessaires.');
  return { key, players, zones, setterTarget: plan.setterTarget,
    hints: phase === 'reception' ? alignmentHints(players) : [] };
}

/**
 * Adapt the supplied examples to another 5-1 service order. A reversed order
 * mirrors only the receiving shape. Attack targets stay on their original side.
 * @param {Playbook} examples @param {Role[]} starters Roles in starting post order.
 * @returns {Playbook}
 */
export function adaptExamples(examples, starters) {
  const reference = examples.referenceOrder;
  if (examples.kind !== 'example' || !reference || starters.length !== 6 || new Set(starters).size !== 6) return examples;
  const start = starters.indexOf('SETTER');
  const order = starters.slice(start).concat(starters.slice(0, start));
  const family = role => role.split('_')[0];
  const reverse = family(order[1]) !== family(reference[1]);
  const rename = { LIBERO: 'LIBERO' };
  for (const [index, role] of reference.entries()) {
    const actual = order[reverse ? (6 - index) % 6 : index];
    if (family(role) !== family(actual)) return examples;
    rename[role] = actual;
  }
  if (!reverse && reference.every(role => rename[role] === role)) return examples;
  const mirror = p => reverse ? { x: Number((9 - p.x).toFixed(6)), y: p.y } : p;
  const remap = (values, transform = v => v) =>
    Object.fromEntries(Object.entries(values).map(([role, value]) => [rename[role], transform(value)]));
  const rotations = {};
  for (const key of rotationKeys) {
    // Reflect posts 1↔5, 2↔4. Posts 3 and 6 lie on the middle axis.
    const source = reverse ? 'P' + (6 - Number(key[1]) || 6) : key;
    const plan = examples.rotations[source];
    const receivers = plan.receivers.map(role => rename[role]);
    rotations[key] = {
      positions: remap(plan.positions, mirror),
      zones: remap(plan.zones, polygon => polygon.map(mirror)),
      receivers: reverse ? receivers.reverse() : receivers,
      fallback: rename[plan.fallback],
      setterTarget: plan.setterTarget,
      movements: remap(plan.movements),
      attack: remap(plan.attack),
    };
  }
  return { ...examples, referenceOrder: order, rotations };
}
