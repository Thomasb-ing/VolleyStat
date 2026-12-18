import { rowFor, requireValid } from '../core/rotation.js';
import { validPoint, validPolygon } from './geometry.js';

/** @typedef {'OUTSIDE_FRONT'|'MIDDLE_FRONT'|'OTHER_FRONT'|'OUTSIDE_BACK'|'MIDDLE_BACK'|'OTHER_BACK'} Assignment */
/** @typedef {'DOUBLE_LINE'|'DOUBLE_CROSS'|'SINGLE_LINE'|'SINGLE_CROSS'} Variant */
/** @typedef {import('./serve-receive.js').Point} Point */
/** @typedef {{blockers:Assignment[],blockerCount:number,droppers:Assignment[],positions:Record<Assignment,Point>,zones:Record<Assignment,Point[]>,duties:Record<Assignment,string[]>}} DefensePlan */
/** @typedef {{variant:Variant,variants:Record<Variant,DefensePlan>}} DefenseChoice */
/** @typedef {{version:1,system:'5-1',phase:'defense',kind:'custom'|'example',rotations:Record<string,Record<string,DefenseChoice>>}} DefenseBook */

export const mainAttacks = ['OUTSIDE_4', 'OPPOSITE_2', 'MIDDLE_3', 'PIPE'];
export const variants = ['DOUBLE_LINE', 'DOUBLE_CROSS', 'SINGLE_LINE', 'SINGLE_CROSS'];
const front = ['OUTSIDE_FRONT', 'MIDDLE_FRONT', 'OTHER_FRONT'];
const back = ['OUTSIDE_BACK', 'MIDDLE_BACK', 'OTHER_BACK'];
const assignments = [...front, ...back];
const duties = ['LINE', 'CROSS', 'SHORT', 'TIP', 'DEEP', 'BLOCK'];

/** Opponent's left is the viewer's right. X is schematic, in metres. */
export function attackOrigin(type) {
  switch (type) {
    case 'OUTSIDE_4': return { side: 'right', x: 7.8 };
    case 'BACKROW_1':
    case 'OPPOSITE_2': return { side: 'left', x: 1.2 };
    case 'MIDDLE_3':
    case 'PIPE': return { side: 'center', x: 4.5 };
    default: return null;
  }
}

/** @param {DefensePlan} plan @param {Variant} variant */
function checkDefensePlan(plan, variant) {
  const count = variant.startsWith('DOUBLE') ? 2 : 1;
  requireValid(plan?.blockerCount === count && Array.isArray(plan.blockers) && plan.blockers.length === count,
    'Nombre de contreurs incohérent.');
  requireValid(Array.isArray(plan.droppers), 'Décrochage à renseigner.');
  const net = [...plan.blockers, ...plan.droppers];
  requireValid(net.length === 3 && front.every(key => net.includes(key)),
    'Contre et décrochage doivent répartir les trois joueurs avant.');
  const covered = new Set();
  for (const key of assignments) {
    requireValid(validPoint(plan.positions?.[key]) && validPolygon(plan.zones?.[key]), 'Position ou polygone incorrect.');
    const tasks = plan.duties?.[key];
    requireValid(Array.isArray(tasks) && tasks.length && tasks.every(task => duties.includes(task))
      && tasks.includes('BLOCK') === plan.blockers.includes(key), 'Responsabilités incohérentes.');
    tasks.forEach(task => covered.add(task));
  }
  requireValid(duties.every(task => covered.has(task)), 'Il manque une responsabilité défensive.');
}

/** @returns {DefenseBook} */
export function validateDefense(data) {
  requireValid(data?.version === 1 && data.system === '5-1' && data.phase === 'defense'
    && ['custom', 'example'].includes(data.kind), 'Format attendu · défense 5-1, version 1.');
  for (let post = 1; post <= 6; post++) {
    for (const type of mainAttacks) {
      const choice = data.rotations?.['P' + post]?.[type];
      requireValid(variants.includes(choice?.variant), `P${post} · ${type} manquante ou variante incorrecte.`);
      for (const variant of variants) {
        try { checkDefensePlan(choice.variants?.[variant], variant); }
        catch (error) { throw new Error(`P${post} · ${type} · ${variant} — ${error.message}`); }
      }
    }
  }
  return data;
}

/** Resolve by tactical family and legal row. A libero inherits the covered assignment.
 * @param {import('./serve-receive.js').Court} court
 * @param {string} type @param {DefenseBook} book @param {Variant} [override] */
export function defenseFormation(court, type, book, override) {
  const setters = court.filter(entry => entry.regular.role === 'SETTER');
  requireValid(setters.length === 1 && court.length === 6 && new Set(court.map(p => p.player.id)).size === 6,
    'Composition incompatible avec le 5-1.');
  const key = 'P' + setters[0].post;
  const choice = book.rotations[key]?.[type];
  requireValid(choice && mainAttacks.includes(type), 'Aucun plan pour cette origine.');
  const variant = override || choice.variant;
  const plan = choice.variants[variant];
  requireValid(plan && variants.includes(variant), 'Variante inconnue.');
  const players = court.map(({ regular, player, post }) => {
    const row = rowFor(post);
    const family = regular.role.startsWith('OUTSIDE_') ? 'OUTSIDE' : regular.role.startsWith('MIDDLE_') ? 'MIDDLE' : 'OTHER';
    const tacticalRole = family + '_' + row.toUpperCase();
    const blocking = plan.blockers.includes(tacticalRole);
    requireValid(!blocking || (row === 'front' && player.role !== 'LIBERO'), 'Contreur arrière interdit.');
    return { ...player, post, row, tacticalRole, blocking, position: plan.positions[tacticalRole],
      responsibilities: plan.duties[tacticalRole] };
  });
  requireValid(new Set(players.map(p => p.tacticalRole)).size === 6, 'Répartition des rôles hors 5-1. Vue par postes.');
  const resolve = role => players.find(p => p.tacticalRole === role);
  const zones = assignments.map(role => ({
    role, playerId: resolve(role).id, number: resolve(role).number, points: plan.zones[role],
  }));
  return { key, type, variant, players, zones, origin: attackOrigin(type),
    blockers: plan.blockers.map(resolve), blockerCount: plan.blockerCount, droppers: plan.droppers.map(resolve) };
}

/** Exchange whole responsibilities between two front players without changing the rotation.
 * @param {DefensePlan} plan @param {Assignment} first @param {Assignment} second */
export function swapFrontAssignments(plan, first, second) {
  requireValid(front.includes(first) && front.includes(second), 'Seuls les joueurs avant peuvent permuter au contre.');
  return swapAssignments(plan, first, second);
}

/** @param {DefensePlan} plan @param {Assignment} first @param {Assignment} second */
export function swapBackAssignments(plan, first, second) {
  requireValid(back.includes(first) && back.includes(second), 'Deux joueurs arrière sont nécessaires.');
  return swapAssignments(plan, first, second);
}

function swapAssignments(plan, first, second) {
  const rename = role => role === first ? second : role === second ? first : role;
  const next = { ...plan, blockers: plan.blockers.map(rename), droppers: plan.droppers.map(rename) };
  for (const field of ['positions', 'zones', 'duties']) {
    next[field] = { ...plan[field], [first]: plan[field][second], [second]: plan[field][first] };
  }
  return next;
}
