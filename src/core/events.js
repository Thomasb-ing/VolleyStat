import { reconcilePlay } from './continuity.js';
import { reviseDerivedGrade } from './results.js';
import { eventSources } from './field-sources.js';
import { spatialFields, reviseSpatial } from './spatial.js';
import { actionOutcomes, qualityScale } from '../../data/notation.js';
import { techniques } from '../../data/techniques.js';
import { allowsRecipient, validateTarget } from './action-draft.js';
import { ActionDefinitions, definitions, choicesFor, detailKeys, validAttackType } from '../../data/action-definitions.js';
import { onCourt, requireValid } from './rotation.js';

/** @typedef {'SERVICE'|'RECEPTION'|'SET'|'ATTACK'|'BLOCK'|'DIG'|'FREE_BALL'|'FAULT'|'UNKNOWN'} ActionType */
/** @typedef {'PERFECT'|'POSITIVE'|'NEUTRAL'|'NEGATIVE'|'FAULT'} Grade */
/** @typedef {'ACE'|'WINNER'|'IN_PLAY'|'BLOCKED_POINT'|'DIRECT_RETURN'|'FAULT'|'SLOWED'|'NO_CONTACT'|'UNKNOWN'} Outcome */
/** @typedef {{tacticalFormationId:string|null, tacticalVersion:string|null}} FormationRef */
/**
 * @typedef {object} GameEvent
 * @property {import("./presets.js").FieldSources} [fieldSources] Omitted on historical events.
 * @property {1} [contextVersion] Opt in to adjacency analysis on replay.
 * @property {import('./continuity.js').Continuation} [continuation]
 * @property {string} eventId
 * @property {string} rallyId
 * @property {number} sequenceIndex Zero-based in this rally.
 * @property {string} timestamp ISO date at capture, preserved on edit.
 * @property {'home'|'away'} teamId
 * @property {string|null} playerId
 * @property {ActionType} actionType
 * @property {number|null} rotationalPosition
 * @property {import('./rotation.js').Role|null} tacticalRole
 * @property {string|null} tacticalFormationId
 * @property {string|null} tacticalVersion
 * @property {string|null} [technique]
 * @property {string|null} [recipientId]
 * @property {string[]|null} [blockerIds]
 * @property {true|null} [blockersComplete] Confirmed list, independent of contact
 * @property {number|null} [blockerCount] Derived only from a confirmed list
 * @property {string|null} [blockTouchId] Explicitly observed blocker contact
 * @property {string|null} [serviceStance]
 * @property {string|null} [tempo]
 * @property {string|null} [direction]
 * @property {string|null} [plannedAttackType]
 * @property {'YES'|'NO'|null} [dive]
 * @property {'YES'|'NO'|null} [pancake]
 * @property {boolean|null} [teamFault]
 * @property {'home'|'away'|null} [originSide]
 * @property {'home'|'away'|null} [targetSide]
 * @property {import('./spatial.js').Point|null} [originPosition] Explicit metres in originSide.
 * @property {import('./spatial.js').Point|null} [targetPosition] May lie outside the court.
 * @property {true|null} [targetOut] Confirmed out, independent of outcome.
 * @property {import('./spatial.js').Point|null} [landingPosition] Opponent ball landing on our side.
 * @property {'home'|null} [landingSide]
 * @property {'home'|'away'|null} [observedSide]
 * @property {number|null} [observedZone]
 * @property {number|null} originZone
 * @property {number|null} targetZone
 * @property {{x:number,y:number}|null} observedPosition Metres, never inferred from formation.
 * @property {Grade|null} quality
 * @property {Outcome|null} outcome
 * @property {import('./rally.js').AttackType|'OTHER'|null} attackType
 * @property {number|null} landingZone
 * @property {string|null} touchedBy
 * @property {string|null} contactEventId Link to an explicitly logged dig or block.
 */
/** @typedef {Pick<GameEvent,'teamId'|'actionType'> & Partial<GameEvent>} EventInput */
/** @typedef {import('./match.js').MatchState} MatchState */

export const actionCodes = Object.fromEntries(definitions.map(def => [def.code, def.id]));
const shortCodes = Object.fromEntries(Object.entries(actionCodes).map(([key, value]) => [value, key]));

export function uniqueId() {
  if (globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
  return [...globalThis.crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, '0')).join('');
}

export function isOpponentAttack(event) {
  return event.teamId === 'away' && Boolean(ActionDefinitions[event.actionType]?.opponentFields.includes('touch'));
}

function checkZone(zone) {
  requireValid(zone === null || (Number.isInteger(zone) && zone >= 1 && zone <= 6), 'Zone attendue entre 1 et 6.');
}

function findMember(state, side, id) {
  const member = onCourt(state.teams[side], state.set.rotations[side]).find(p => p.player.id === id);
  requireValid(member, 'Ce joueur n’est pas sur le terrain.');
  return member;
}

// Optional extension keeps the shape of older schemaVersion 1 events intact on replay.
const extraFields = ['technique', 'recipientId', 'blockerIds', 'teamFault', 'originSide', 'targetSide'];

const observationKeys = [...detailKeys, 'blockersComplete', 'blockerCount', 'blockTouchId'];

/** An explicit fault after the same team's failed gesture must not count twice. */
export function repeatsFault(previous, event) {
  return Boolean(ActionDefinitions[event.actionType]?.validation.preventDuplicate &&
    previous?.teamId === event.teamId && previous.outcome === 'FAULT');
}

function observationFields(input) {
  if (!observationKeys.some(key => Object.hasOwn(input, key))) return {};
  const { actionType, blockerIds, blockersComplete = null, blockTouchId = null } = input;
  const details = {};
  for (const key of detailKeys) {
    const value = input[key] ?? null;
    requireValid(value === null || (typeof value === 'string' && Object.hasOwn(choicesFor(actionType, key), value)),
      'Détail incompatible avec le geste.');
    details[key] = value;
  }
  requireValid(blockersComplete === null || (blockersComplete === true && blockerIds?.length),
    'Confirmez une liste de contreurs non vide.');
  const blockerCount = blockersComplete ? blockerIds.length : null;
  requireValid(input.blockerCount == null || input.blockerCount === blockerCount, 'Nombre de contreurs incorrect.');
  requireValid(blockTouchId === null || (blockerIds?.includes(blockTouchId) && input.outcome !== 'NO_CONTACT'),
    'Le contact doit correspondre à un participant et au résultat du contre.');
  return { ...details, blockersComplete, blockerCount, blockTouchId };
}

function consoleFields(state, input) {
  if (!extraFields.some(key => Object.hasOwn(input, key))) return {};
  const { teamId, actionType, playerId, technique = null, recipientId = null, blockerIds = null,
    teamFault = null, originSide = null, targetSide = null } = input;
  requireValid(technique === null || (typeof technique === 'string' && Object.hasOwn(techniques[actionType], technique)), 'Technique incompatible.');
  if (recipientId !== null) {
    requireValid(allowsRecipient(actionType) && playerId !== recipientId, 'Destinataire incorrect.');
    findMember(state, teamId, recipientId);
  }
  if (blockerIds !== null) {
    const rules = ActionDefinitions[actionType].validation;
    requireValid(rules.actor === 'participants' && playerId == null && Array.isArray(blockerIds) &&
      blockerIds.length >= 1 && blockerIds.length <= rules.maxBlockers && new Set(blockerIds).size === blockerIds.length,
      'Sélectionnez des contreurs distincts.');
    for (const id of blockerIds) findMember(state, teamId, id);
  }
  requireValid(teamFault === null || (teamFault === true && !playerId && ActionDefinitions[actionType].validation.actor === 'individualOrTeam'), 'Faute d’équipe incorrecte.');
  requireValid(originSide === null || (input.originZone != null && originSide === teamId), 'Camp de départ incorrect.');
  requireValid(targetSide === null || ((input.targetZone != null || input.targetOut === true) && ['home', 'away'].includes(targetSide)), 'Camp de destination incorrect.');
  return { technique, recipientId, blockerIds: blockerIds && [...blockerIds], teamFault, originSide, targetSide };
}

/** Normalize observations against the actual lineup, independent of coordinates.
 * @param {MatchState} state @param {EventInput} input
 * @param {Pick<GameEvent,'eventId'|'sequenceIndex'|'timestamp'>} identity
 * @param {{replay?:boolean,previous?:GameEvent}} [context] Historical targets may precede the current catalogue.
 * @returns {GameEvent} */
export function buildEvent(state, input, identity, { replay = false, previous } = {}) {
  const { teamId, playerId = null, actionType, originZone = null, targetZone = null, observedPosition = null,
    quality = null, outcome = null, attackType = null, landingZone = null, touchedBy = null,
    tacticalFormationId = null, tacticalVersion = null } = input;
  requireValid(['home', 'away'].includes(teamId) && Object.hasOwn(shortCodes, actionType), 'Équipe ou action inconnue.');
  const rules = ActionDefinitions[actionType].validation;
  const details = { ...consoleFields(state, input), ...observationFields(input), ...spatialFields(input) };
  const sameTarget = previous && teamId === previous.teamId && actionType === previous.actionType &&
    targetZone === previous.targetZone && details.targetSide === previous.targetSide;
  if (!replay && !sameTarget) validateTarget(actionType, teamId, details.targetSide);
  requireValid(playerId !== null || teamId === 'away' || rules.actor === 'optional' || details.teamFault || details.blockerIds, 'Choisissez le joueur observé.');
  const member = playerId === null ? null : findMember(state, teamId, playerId);
  // The actual contact may be irregular. Serving order and planned blockers stay independent.
  requireValid(quality === null || qualityScale[actionType].includes(quality), 'Qualité incompatible avec cette action.');
  requireValid(outcome === null || actionOutcomes[actionType].includes(outcome), 'Résultat incompatible avec cette action.');
  requireValid(validAttackType(actionType, teamId, attackType), 'Type d’attaque incorrect.');
  [originZone, targetZone, landingZone].forEach(checkZone);
  requireValid(observedPosition === null || [observedPosition?.x, observedPosition?.y].every(
    value => Number.isFinite(value) && value >= 0 && value <= 9), 'Indiquez X et Y entre 0 et 9 m.');
  requireValid(isOpponentAttack(input) || (landingZone === null && touchedBy === null), 'Observation réservée au retour adverse.');
  if (touchedBy !== null) findMember(state, 'home', touchedBy);
  const event = { eventId: identity.eventId, timestamp: identity.timestamp, sequenceIndex: identity.sequenceIndex,
    rallyId: state.set.rallyId, teamId, playerId, actionType, rotationalPosition: member?.post ?? null,
    tacticalRole: member?.player.role ?? null, tacticalFormationId, tacticalVersion,
    originZone, targetZone, observedPosition: observedPosition && { x: observedPosition.x, y: observedPosition.y },
    quality, outcome, attackType, landingZone, touchedBy, contactEventId: null, ...details };
  if (previous?.contextVersion === 1 || (!previous && (!replay || input.contextVersion === 1))) event.contextVersion = 1;
  Object.assign(event, eventSources(input, event, replay ? null : previous));
  if (previous && !replay) reviseDerivedGrade(previous, event);
  // A correction may itself have created the first link to an already logged next event.
  const link = replay && previous ? input.continuation : previous?.continuation;
  if (link && event.fieldSources?.outcome === 'DERIVED' && outcome === 'IN_PLAY') {
    requireValid(typeof link.eventId === 'string' && [null, 'GENERAL', 'INDIVIDUAL', 'CONTEXT'].includes(link.preset),
      'Provenance du résultat incorrecte.');
    event.continuation = { eventId: link.eventId, preset: link.preset };
  }
  return event;
}

/** Keep the compact projection used by the existing tactics UI. @param {GameEvent} event */
export function entryFor(event) {
  if (isOpponentAttack(event)) {
    const { attackType, landingZone, touchedBy } = event;
    return { action: 'opponentAttack', attackType: attackType ?? (event.actionType === 'FREE_BALL' ? 'FREE_BALL' : 'UNKNOWN'),
      landingZone, touchedBy };
  }
  return { action: shortCodes[event.actionType], player: event.playerId, teamId: event.teamId };
}

/** Legacy individual blocks recorded the observed player directly. Participants alone imply no contact. */
export function contactPlayer(event) {
  if (event?.actionType === 'DIG') return event.playerId;
  if (event?.actionType !== 'BLOCK' || event.outcome === 'NO_CONTACT') return null;
  return event.blockTouchId ?? (event.blockerIds ? null : event.playerId);
}

function linkedContact(attack, touchedBy, contactEventId) {
  const next = { ...attack, touchedBy, contactEventId };
  if (attack.fieldSources) {
    next.fieldSources = { ...attack.fieldSources };
    if (touchedBy) next.fieldSources.touchedBy = 'DERIVED';
    else delete next.fieldSources.touchedBy;
  }
  return next;
}

/** @param {GameEvent[]} events @param {GameEvent} event */
export function appendEvent(events, event) {
  const result = [...events, event];
  const last = events.at(-1);
  if (last && isOpponentAttack(last) && !last.touchedBy && event.teamId === 'home' && contactPlayer(event)) {
    result[events.length - 1] = linkedContact(last, contactPlayer(event), event.eventId);
  }
  return reconcilePlay(result, events.length);
}

/** Correct or remove one event. Manual contacts never follow a subsequent edit.
 * @param {MatchState} state @param {string} eventId @param {Partial<GameEvent>|null} patch
 * @param {boolean} [replay] */
export function reviseEvents(state, eventId, patch, replay = false) {
  const events = state.set.events;
  const index = events.findIndex(event => event.eventId === eventId);
  requireValid(index >= 0, 'Cette action est introuvable.');
  const old = events[index];
  const revised = [...events];
  if (patch === null) revised.splice(index, 1);
  else {
    const candidate = { ...old, ...patch };
    if (candidate.actionType !== old.actionType) {
      for (const field of ['quality', 'outcome', 'attackType']) {
        if (!Object.hasOwn(patch, field)) candidate[field] = null;
      }
    }
    if (candidate.actionType !== old.actionType || candidate.teamId !== old.teamId) {
      for (const key of [...extraFields, ...observationKeys]) if (!Object.hasOwn(patch, key)) delete candidate[key];
    }
    if (Object.hasOwn(patch, 'blockerIds') || Object.hasOwn(patch, 'blockersComplete')) {
      if (!Object.hasOwn(patch, 'blockerCount')) delete candidate.blockerCount;
      if (old.blockersComplete && Object.hasOwn(patch, 'blockerIds') && !Object.hasOwn(patch, 'blockersComplete')) candidate.blockersComplete = null;
    }
    if (!candidate.originZone) delete candidate.originSide;
    if (!candidate.targetZone && !candidate.targetOut) delete candidate.targetSide;
    if (candidate.playerId) {
      delete candidate.blockerIds;
      if (!patch.blockTouchId && !patch.blockersComplete) {
        delete candidate.blockersComplete;
        delete candidate.blockTouchId;
        delete candidate.blockerCount;
      }
      delete candidate.teamFault;
    }
    if (!isOpponentAttack(candidate)) candidate.touchedBy = candidate.landingZone = null;
    reviseSpatial(old, candidate, patch);
    const updated = buildEvent(state, candidate, old, { previous: old, replay });
    if (isOpponentAttack(updated) && !Object.hasOwn(patch, 'touchedBy')) updated.contactEventId = old.contactEventId;
    revised[index] = updated;
  }
  const linked = revised.map((event, sequenceIndex) => {
    if (event.contactEventId === eventId) {
      const replacement = patch && revised[index];
      const touchedBy = replacement?.teamId === 'home' ? contactPlayer(replacement) : null;
      return linkedContact(event, touchedBy, touchedBy ? eventId : null);
    }
    return event.sequenceIndex === sequenceIndex ? event : { ...event, sequenceIndex };
  });
  return reconcilePlay(linked, index);
}

/** Advisory state machine. Only explicit observations enter the log.
 * @param {Pick<import('./match.js').SetState,'serving'|'events'|'winner'>} set */
export function suggestNext({ serving, events, winner }) {
  const last = events.at(-1);
  if (winner) return { state: 'CLOSED', actions: [] };
  if (!last) return { state: 'START', actions: [serving === 'home' ? 'SERVICE' : 'RECEPTION'] };
  const { actionType, teamId, outcome } = last;
  if (['WINNER', 'ACE', 'BLOCKED_POINT', 'FAULT'].includes(outcome) || actionType === 'FAULT') {
    return { state: 'POINT', actions: [] };
  }
  if (teamId === 'away') {
    if (actionType === 'SERVICE') return { state: 'RECEIVE', actions: ['RECEPTION'] };
    if (actionType === 'ATTACK') return { state: 'DEFEND', actions: ['DIG', 'BLOCK'] };
    if (actionType === 'FREE_BALL' || actionType === 'BLOCK' || outcome === 'DIRECT_RETURN') {
      return { state: 'RETURN', actions: ['DIG'] };
    }
    return { state: 'OPPONENT', actions: [] };
  }
  if (actionType === 'ATTACK' && outcome === 'IN_PLAY') return { state: 'OPPONENT_ATTACK', actions: [] };
  if (outcome === 'DIRECT_RETURN' || ['ATTACK', 'SERVICE', 'FREE_BALL'].includes(actionType)) {
    return { state: 'OPPONENT', actions: ['DIG', 'BLOCK'] };
  }
  if (actionType === 'BLOCK' && outcome === 'NO_CONTACT') return { state: 'DEFEND', actions: ['DIG'] };
  if (actionType === 'SET') return { state: 'FINISH', actions: ['ATTACK'] };
  if (['DIG', 'BLOCK', 'RECEPTION'].includes(actionType)) return { state: 'BUILD', actions: ['SET', 'ATTACK'] };
  return { state: 'OPEN', actions: [] };
}

/** Continue without persisting the suggested contact. @param {ActionType} action */
export function skipSuggestion(action) {
  const following = { RECEPTION: 'SET', DIG: 'SET', BLOCK: 'SET', SET: 'ATTACK',
    SERVICE: 'DIG', ATTACK: 'DIG', FREE_BALL: 'DIG' };
  return following[action] ?? null;
}
