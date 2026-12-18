import { opponentReturns } from '../../data/action-definitions.js';

/**
 * @typedef {'OUTSIDE_4'|'OPPOSITE_2'|'MIDDLE_3'|'PIPE'|'BACKROW_1'|'SETTER_DUMP'|'FREE_BALL'|'UNKNOWN'} AttackType
 * @typedef {{action:'opponentAttack', attackType:AttackType, landingZone:number|null, touchedBy:string|null}} OpponentAttack
 * @typedef {{action:string, player:string|number|null, teamId?:'home'|'away'}|OpponentAttack} Entry
 */
export const attackTypes = Object.freeze(Object.keys(opponentReturns));

/** @param {Entry[]} entries @returns {OpponentAttack|undefined} */
export function latestAttack(entries) {
  return entries.findLast(entry => entry.action === 'opponentAttack');
}

/** @typedef {{home:number, away:number}} Score */
/** @typedef {{score:Score, entries:Entry[]}} Rally */
/** @template T
 * @typedef {{type:string, side?:string, rallyStart?:T, before:T, after:T}} Transition */
/** @template T
 * @typedef {{current:T, previous:Transition<T>[]}} Session */

/** @template T
 * @param {Session<T>} session @param {T} next @param {string} type @param {string} [side] @param {T} [rallyStart]
 * @returns {Session<T>} */
export function commit({ current, previous }, next, type, side, rallyStart) {
  const change = { type, side, rallyStart, before: current, after: next };
  return { current: next, previous: [...previous, change] };
}

/** @template T
 * @param {Session<T>} session @returns {Session<T>} */
export function undo(session) {
  const { previous } = session;
  if (!previous.length) return session;
  return { current: previous.at(-1).before, previous: previous.slice(0, -1) };
}

/** @template {Rally} T
 * @param {T} rally @param {Entry} entry @returns {T} */
export function appendEntry(rally, entry) {
  return { ...rally, entries: [...rally.entries, { ...entry }] };
}

/** @template {Rally} T
 * @param {T} rally @param {'home'|'away'} team @returns {T} */
export function scoreRally(rally, team) {
  const { score } = rally;
  return { ...rally, score: { ...score, [team]: score[team] + 1 }, entries: [] };
}

/** @param {Rally} initial @returns {Session<Rally>} */
export function createSession({ score, entries }) {
  return entries.reduce(recordAction, { current: { score, entries: [] }, previous: [] });
}

/** @param {Session<Rally>} session @param {Entry} entry */
export function recordAction(session, entry) {
  return commit(session, appendEntry(session.current, entry), 'action');
}

/** @param {Session<Rally>} session @param {'home'|'away'} team */
export function recordPoint(session, team) {
  return commit(session, scoreRally(session.current, team), 'point', team);
}
