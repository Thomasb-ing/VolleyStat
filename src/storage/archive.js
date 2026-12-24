import { validateDraft } from '../core/action-draft.js';
import { actionCodes, uniqueId } from '../core/events.js';
import { validatePoint, changePlayer, correctEvent, courtFor, createMatch, logEvent, removeEvent, setEndCause, sides, startNextSet } from '../core/match.js';
import { requireValid } from '../core/rotation.js';
import { validateDefense, variants, mainAttacks } from '../tactics/defense.js';
import { rotationKeys, validatePlaybook } from '../tactics/serve-receive.js';
import { formationRef, planVersion } from '../tactics/revision.js';

export const schemaVersion = 1;

/** @typedef {import('../core/match.js').MatchSession} MatchSession */
/** @typedef {{matchId:string,createdAt:string,copyOf:string|null}} MatchIdentity */
/** @typedef {{reception:object|null,defense:object|null,revisions:object[]}} Tactics */
/**
 * @typedef {object} Archive
 * @property {number} schemaVersion
 * @property {string} matchId
 * @property {string|null} copyOf
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {import('../core/match.js').MatchState} match
 * @property {string} firstRallyId
 * @property {object[]} history Replay commands in chronological order.
 * @property {Tactics} tactics Active books and plans previously referenced by events.
 * @property {object} view Current input mode, selected action and court display.
 */

export function matchIdentity() {
  return { matchId: uniqueId(), createdAt: new Date().toISOString(), copyOf: null };
}

function starters(set) {
  return Object.fromEntries(sides.map(side => [side, set.rotations[side].lineup.starters]));
}

// Keep one command per transition instead of repeating all prior rallies for every undo step.
function commandFor({ type, side, before, after, finalEvent, inputBefore }) {
  const set = after.set;
  switch (type) {
    case 'action':
    case 'opponentAttack': return { type, event: set.events.at(-1) };
    case 'correction': {
      // A linked opponent attack may also have changed, always before the edited contact.
      const event = set.events.findLast((item, index) => item !== before.set.events[index]);
      return { type, event };
    }
    case 'deletion': return { type, eventId: before.set.events.find((event, i) => event.eventId !== set.events[i]?.eventId).eventId };
    case 'cause': return { type, endCause: set.endCause };
    case 'point': {
      const { endedAt, tacticalVersion } = set.rallies.at(-1);
      return { type, side, endedAt, tacticalVersion, nextRallyId: set.rallyId, ...(finalEvent ? { event: finalEvent } : {}),
        ...(inputBefore ? { inputBefore } : {}) };
    }
    case 'set': return { type, lineups: starters(set), serving: set.firstServing, rallyId: set.rallyId };
    case 'libero':
    case 'substitution': {
      const prior = courtFor(before, side);
      const changed = courtFor(after, side).find(({ player }, i) => player.id !== prior[i].player.id);
      const playerId = type === 'libero' ? set.rotations[side].libero?.playerId ?? null : changed.player.id;
      return { type, side, playerId, post: changed.post };
    }
    default: throw new Error('Transition de match inconnue.');
  }
}

/** @param {MatchIdentity} identity @param {MatchSession} session @param {Tactics} tactics @param {object} view
 * @returns {Archive} */
export function snapshot(identity, session, tactics, view = {}) {
  const first = session.previous[0]?.before ?? session.current;
  return { schemaVersion, matchId: identity.matchId, createdAt: identity.createdAt, copyOf: identity.copyOf,
    updatedAt: new Date().toISOString(), match: session.current, firstRallyId: first.set.rallyId,
    history: session.previous.map(commandFor), tactics, view };
}

/** @param {Tactics} books */
export function currentFormations(books) {
  const plans = [];
  for (const key of books.reception ? rotationKeys : []) {
    const plan = books.reception.rotations[key];
    for (const phase of ['reception', 'attack']) {
      plans.push({ ...formationRef(phase, { key }, books.reception), plan });
    }
  }
  for (const key of books.defense ? rotationKeys : []) {
    const group = books.defense.rotations[key];
    for (const type of mainAttacks) {
      for (const variant of variants) {
        const view = { key, type, variant };
        plans.push({ ...formationRef('defense', view, books.defense), plan: group[type].variants[variant] });
      }
    }
  }
  return plans;
}

/** Preserve plans in use before editing a book or adapting it to another lineup. */
export function retainPlans(books, history) {
  const refs = new Set(history.map(step => step.event?.tacticalFormationId + '@' + step.event?.tacticalVersion));
  const pointVersions = new Set(history.filter(step => step.type === 'point').map(step => step.tacticalVersion));
  const key = item => item.tacticalFormationId + '@' + item.tacticalVersion;
  const kept = new Map(books.revisions.map(item => [key(item), item]));
  for (const item of currentFormations(books)) {
    if (refs.has(key(item)) || pointVersions.has(item.tacticalVersion)) kept.set(key(item), item);
  }
  return [...kept.values()];
}

function validId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id);
}

function validTime(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function sameData(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && sameData(a[k], b[k]));
}

function replay(session, step, ids) {
  const { type, side, event } = step;
  switch (type) {
    case 'action':
    case 'opponentAttack': {
      requireValid(validId(event.eventId) && !ids.has(event.eventId) && validTime(event.timestamp), 'Identité d’événement incorrecte.');
      ids.add(event.eventId);
      return logEvent(session, event, event);
    }
    case 'correction': {
      const patch = { ...event };
      if (event.contactEventId) delete patch.touchedBy;
      return correctEvent(session, event.eventId, patch, { replay: true });
    }
    case 'deletion': return removeEvent(session, step.eventId);
    case 'cause': return setEndCause(session, step.endCause);
    case 'libero':
    case 'substitution': return changePlayer(session, side, { kind: type, post: step.post, playerId: step.playerId });
    case 'set': return startNextSet(session, step.lineups, step.serving, step.rallyId);
    case 'point':
      requireValid(validTime(step.endedAt), 'Date de point incorrecte.');
      if (event) {
        requireValid(validId(event.eventId) && !ids.has(event.eventId) && validTime(event.timestamp), 'Dernier geste incorrect.');
        ids.add(event.eventId);
      }
      if (step.inputBefore != null) {
        const { draft, keyboardField } = step.inputBefore;
        requireValid(event && draft?.actionType === event.actionType && draft.teamId === event.teamId &&
          (keyboardField === undefined || typeof keyboardField === 'string'), 'Brouillon du point incorrect.');
        validateDraft(draft, courtFor(session.current, 'home').map(item => item.player.id));
      }
      return validatePoint(session, { rallyId: session.current.set.rallyId, winner: side, finalEvent: event, inputBefore: step.inputBefore,
        confirmReturn: true, endedAt: step.endedAt, nextRallyId: step.nextRallyId, tacticalVersion: step.tacticalVersion }, event);
    default: throw new Error('Opération de match inconnue.');
  }
}

/** Rebuild the shared immutable states needed by undo. Reject inconsistent files before writing.
 * @param {Archive} archive @returns {MatchSession} */
export function restoreSession(archive) {
  requireValid(archive?.schemaVersion === schemaVersion, 'Version de sauvegarde incompatible. Version attendue · ' + schemaVersion);
  const { match, matchId, firstRallyId, history, tactics, view } = archive;
  requireValid(validId(matchId) && validId(firstRallyId) && validTime(archive.createdAt) && validTime(archive.updatedAt)
    && Array.isArray(history) && match?.set && Array.isArray(match.completed) && Array.isArray(tactics?.revisions)
    && view && typeof view === 'object', 'Sauvegarde de match incomplète.');
  if (tactics.reception !== null) validatePlaybook(tactics.reception);
  if (tactics.defense !== null) validateDefense(tactics.defense);
  const formations = currentFormations(tactics);
  const known = new Set(formations.map(item => item.tacticalFormationId));
  for (const item of tactics.revisions) {
    requireValid(known.has(item?.tacticalFormationId) && item.plan && item.tacticalVersion === planVersion(item.plan, 1),
      'Ancienne version tactique invalide.');
  }
  const references = new Set([...formations, ...tactics.revisions].map(item => item.tacticalFormationId + '@' + item.tacticalVersion));
  for (const { event } of history) {
    if (event?.tacticalFormationId != null) {
      requireValid(references.has(event.tacticalFormationId + '@' + event.tacticalVersion), 'Version tactique manquante.');
    }
  }
  requireValid(view.pendingAction == null || Object.hasOwn(actionCodes, view.pendingAction), 'Action présélectionnée incorrecte.');
  requireValid(view.phase === undefined || ['rotation', 'reception', 'attack', 'defense'].includes(view.phase), 'Vue de terrain inconnue.');
  requireValid(!view.overrides || (Array.isArray(view.overrides) && view.overrides.every(pair =>
    Array.isArray(pair) && typeof pair[0] === 'string' && variants.includes(pair[1]))), 'Variante de défense incorrecte.');
  const first = match.completed[0] ?? match.set;
  let session = createMatch({ teams: match.teams, rules: match.rules, lineups: starters(first), serving: first.firstServing }, firstRallyId);
  const ids = new Set([firstRallyId]);
  for (const step of history) {
    session = replay(session, step, ids);
    const transition = session.previous.at(-1);
    requireValid(sameData(commandFor(transition), step), 'Historique de saisie incohérent.');
    if (step.type === 'point' || step.type === 'set') {
      const id = session.current.set.rallyId;
      requireValid(validId(id) && !ids.has(id), 'Identifiant d’échange absent ou dupliqué.');
      ids.add(id);
    }
  }
  const players = courtFor(session.current, 'home').map(item => item.player.id);
  if (view.draft != null) validateDraft(view.draft, players);
  if (view.quickEdit != null) {
    requireValid(view.draft?.actionType && view.quickEdit.eventId &&
      view.quickEdit.eventId === session.current.set.events.at(-1)?.eventId, 'Correction en cours invalide.');
    validateDraft(view.quickEdit.draft, players);
  }
  requireValid(sameData(session.current, match), 'Le journal ne correspond pas au match fourni.');
  return session;
}

export function serializeMatch(archive) {
  return JSON.stringify(archive);
}

export function parseMatch(text) {
  let archive;
  try { archive = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw new Error('Fichier JSON illisible.'); }
  restoreSession(archive);
  return archive;
}

export function duplicateMatch(archive) {
  const identity = matchIdentity();
  return { ...structuredClone(archive), ...identity, updatedAt: identity.createdAt, copyOf: archive.matchId };
}

/** An import can only add a new ID. Replacing an existing save is a separate, explicit operation. */
export function importStatus(existing, incoming) {
  if (!existing) return 'new';
  return sameData(existing, incoming) ? 'identical' : 'conflict';
}
