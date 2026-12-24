import { isAutomatic, manualValue, validateSources } from './field-sources.js';
import { techniques } from '../../data/techniques.js';
import { ActionDefinitions, choicesFor, detailKeys, requiredTargetSide, validAttackType } from '../../data/action-definitions.js';
import { coordinates, validateSelection, zoneAt } from './spatial.js';
import { requireValid } from './rotation.js';

/** @typedef {'home'|'away'} Side */
/** @typedef {import('./spatial.js').CourtSelection} CourtZone */
/** @typedef {'actor'|'recipient'|'blockers'|'origin'|'destination'|'landing'|'touch'|'blockTouchId'|'observedPosition'} DraftField */
/**
 * @typedef {object} ActionDraft
 * @property {import('./events.js').ActionType|null} actionType
 * @property {Side} teamId
 * @property {string|null} actorId
 * @property {string|null} [suggestedActorId] A hint, never a confirmed actor.
 * @property {import("./presets.js").FieldSources} [fieldSources] Explicit clears are MANUAL.
 * @property {string|null} recipientId
 * @property {string[]|null} blockerIds
 * @property {true|null} blockersComplete Confirmed by the observer
 * @property {string|null} blockTouchId
 * @property {string|null} serviceStance
 * @property {string|null} tempo
 * @property {string|null} direction
 * @property {string|null} plannedAttackType
 * @property {'YES'|'NO'|null} dive
 * @property {'YES'|'NO'|null} pancake
 * @property {boolean|null} teamFault
 * @property {string|null} technique
 * @property {import('./events.js').Grade|null} quality
 * @property {import('./events.js').Outcome|null} outcome
 * @property {import('./rally.js').AttackType|'OTHER'|null} attackType
 * @property {CourtZone|null} origin
 * @property {CourtZone|null} destination
 * @property {{x:number,y:number}|null} observedPosition
 * @property {{x:number,y:number}|null} landingPosition
 * @property {number|null} landingZone
 * @property {string|null} touchedBy
 * @property {DraftField} activeField
 * @property {string} interactionMode Explicit SELECT_* mode from the catalogue, or VIEW_ONLY.
 */

export function allowsRecipient(type) {
  return Boolean(ActionDefinitions[type]?.courtModes.recipient);
}

export function isSpatialMode(mode) {
  return ['SELECT_ORIGIN', 'SELECT_DESTINATION', 'SELECT_LANDING', 'SELECT_OBSERVED_POSITION'].includes(mode);
}

/** Return a hint only. The caller must explicitly pick the player to create an observation.
 * @param {ActionDraft} draft @param {Array} players @param {import('./match.js').SetState} set */
export function suggestedActor(draft, players, set) {
  if (draft.teamId !== 'home' || draft.actorId || set.winner) return null;
  const last = set.events.at(-1);
  switch (ActionDefinitions[draft.actionType]?.validation.suggest) {
    case 'server': return set.serving === 'home' ? players.find(p => p.post === 1) ?? null : null;
    case 'setter': {
      const setters = players.filter(p => p.role === 'SETTER');
      return setters.length === 1 ? setters[0] : null;
    }
    case 'recipient': return last?.teamId === 'home' && last.actionType === 'SET' ?
      players.find(p => p.id === last.recipientId) ?? null : null;
    default: return null;
  }
}

const emptyDetails = Object.fromEntries([...detailKeys, 'blockTouchId', 'blockersComplete'].map(key => [key, null]));

/** Extend old view snapshots in memory without modifying their event journal. */
export function restoreDraft(saved) {
  const next = { ...emptyDetails, landingPosition: null, ...saved };
  return ['auto', 'zone', 'player'].includes(saved.interactionMode) ? focusField(next, saved.activeField) : next;
}

/** @returns {ActionDraft} */
export function createDraft(actionType = null, teamId = 'home', attackType = null) {
  requireValid(actionType === null || Object.hasOwn(techniques, actionType), 'Action inconnue.');
  requireValid(['home', 'away'].includes(teamId), 'Équipe inconnue.');
  const draft = { ...emptyDetails, actionType, teamId, actorId: null, recipientId: null, blockerIds: null, teamFault: null,
    technique: null, quality: null, outcome: null, attackType, origin: null, destination: null,
    observedPosition: null, landingPosition: null, landingZone: null, touchedBy: null };
  if (teamId === 'home' && ActionDefinitions[actionType]?.validation.actor === 'participants') return focusField(draft, 'blockers');
  return focusField(draft, teamId === 'away' ? 'destination' : 'actor');
}

/** @param {ActionDraft} draft @param {DraftField} activeField */
export function focusField(draft, activeField) {
  const mode = ActionDefinitions[draft.actionType]?.courtModes[activeField];
  const interactionMode = mode ?? 'VIEW_ONLY';
  return { ...draft, activeField, interactionMode };
}

/** @param {ActionDraft} draft */
export function destinationSide(draft) {
  const required = requiredTargetSide(draft.actionType, draft.teamId);
  if (required) return required;
  if (draft.teamId === 'away') return 'home';
  return allowsRecipient(draft.actionType) && draft.outcome !== 'DIRECT_RETURN' ? 'home' : 'away';
}

/** @param {ActionDraft} draft */
export function toggleOption(draft, field, value) {
  const choices = choicesFor(draft.actionType, field, draft.teamId);
  requireValid(typeof value === 'string' && Object.hasOwn(choices, value), 'Option incompatible avec le geste.');
  const remove = draft[field] === value && !isAutomatic(draft.fieldSources?.[field]);
  const next = manualValue(draft, field, remove ? null : value);
  if (field === 'outcome' && next.outcome === 'NO_CONTACT') {
    requireValid(!draft.blockTouchId, 'Retirez le contact réel avant de choisir une tentative sans contact.');
    if (draft.teamId === 'home') return focusField(next, 'blockers');
  }
  return next;
}

/** @param {ActionDraft} draft */
export function toggleCollective(draft) {
  requireValid(draft.teamId === 'home' && ActionDefinitions[draft.actionType].validation.actor === 'individualOrTeam', 'Faute attendue.');
  return focusField({ ...draft, actorId: null, teamFault: draft.teamFault ? null : true }, 'actor');
}

/** @param {ActionDraft} draft */
export function confirmBlockers(draft) {
  requireValid(draft.actionType === 'BLOCK' && draft.blockerIds?.length, 'Indiquez les contreurs.');
  return focusField({ ...draft, blockersComplete: draft.blockersComplete ? null : true }, 'blockers');
}

/** @param {ActionDraft} draft @param {{x:number,y:number}|null} position */
export function observePosition(draft, position) {
  requireValid(ActionDefinitions[draft.actionType]?.courtModes.observedPosition &&
    (position === null || [position.x, position.y].every(n => Number.isFinite(n) && n >= 0 && n <= 9)),
    'Position réelle hors du terrain.');
  return focusField({ ...draft, observedPosition: coordinates(position) }, draft.teamId === 'away' ? 'destination' : 'actor');
}

/** @param {ActionDraft} draft @param {string} id */
export function pickPlayer(draft, id) {
  requireValid(draft.actionType, 'Choisissez une action.');
  requireValid(draft.interactionMode !== 'VIEW_ONLY' && !isSpatialMode(draft.interactionMode), 'Sélectionnez une position sur le terrain.');
  if (draft.teamId === 'away') {
    requireValid(draft.interactionMode === 'SELECT_CONTACT' && ActionDefinitions[draft.actionType].opponentFields.includes('touch'), 'Choisissez une action de notre équipe pour sélectionner un joueur.');
    return { ...draft, touchedBy: draft.touchedBy === id ? null : id };
  }
  const rules = ActionDefinitions[draft.actionType].validation;
  if (['SELECT_BLOCKERS', 'SELECT_BLOCK_CONTACT'].includes(draft.interactionMode)) {
    const ids = draft.blockerIds ?? (draft.actorId ? [draft.actorId] : []);
    if (draft.interactionMode === 'SELECT_BLOCK_CONTACT') {
      requireValid(draft.outcome !== 'NO_CONTACT' && ids.includes(id), 'Choisissez un participant au contre.');
      return focusField({ ...draft, blockTouchId: draft.blockTouchId === id ? null : id }, 'blockers');
    }
    const selected = ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id];
    requireValid(selected.length <= rules.maxBlockers, rules.maxBlockers + ' contreurs au maximum.');
    return focusField({ ...draft, actorId: null, blockerIds: selected.length ? selected : null,
      blockersComplete: null, blockTouchId: selected.includes(draft.blockTouchId) ? draft.blockTouchId : null }, 'blockers');
  }
  const mainFields = ActionDefinitions[draft.actionType].primaryFields;
  if (draft.interactionMode === 'SELECT_RECIPIENT') {
    const passer = draft.actionType === 'SET' && draft.suggestedActorId;
    requireValid(id !== draft.actorId && id !== passer, 'Sélectionnez un coéquipier ou changez le passeur.');
    const next = manualValue(draft, 'recipientId', draft.recipientId === id ? null : id);
    if (passer && next.recipientId) {
      next.actorId = passer;
      next.suggestedActorId = null;
    }
    return focusField(next, next.actorId ? 'recipient' : 'actor');
  }
  requireValid(draft.interactionMode === 'SELECT_ACTOR', 'Choisissez le champ auteur.');
  const next = { ...manualValue(draft, 'actorId', id), suggestedActorId: null, teamFault: null, recipientId: draft.recipientId === id ? null : draft.recipientId };
  if (mainFields.includes('recipient')) return focusField(next, 'recipient');
  if (mainFields.includes('destination')) return focusField(next, 'destination');
  return focusField(next, 'actor');
}

export function validateTarget(type, teamId, side) {
  const required = requiredTargetSide(type, teamId);
  requireValid(side == null || !required || side === required,
    required === 'home' ? 'Sélectionnez une zone dans notre camp.' : 'Sélectionnez la zone adverse.');
}

/** Camp restrictions for the current tool. Null allows both halves. */
export function spatialSide(draft) {
  if (draft.activeField === 'landing') return 'home';
  if (draft.activeField === 'destination') return requiredTargetSide(draft.actionType, draft.teamId);
  return draft.teamId;
}

/** One reducer for a mouse, pen, touch or keyboard sample.
 * @param {ActionDraft} draft @param {CourtZone|null} point */
export function pickLocation(draft, point) {
  requireValid(isSpatialMode(draft.interactionMode), 'Activez un champ spatial.');
  const field = draft.activeField;
  if (point) {
    validateSelection(point, field === 'destination');
    const side = spatialSide(draft);
    requireValid(!side || side === point.side, side === 'home' ? 'Sélectionnez notre camp.' : 'Sélectionnez le camp adverse.');
  }
  if (field === 'observedPosition') {
    requireValid(!point || coordinates(point), 'Déplacez le repère avec les flèches avant de valider.');
    return observePosition(draft, point);
  }
  if (field === 'landing') return { ...draft, landingZone: point?.zone ?? null, landingPosition: coordinates(point) };
  const next = { ...draft, [field]: point && { ...point } };
  if (draft.teamId === 'home' && !readyToRecord(next) && !draft.suggestedActorId) return focusField(next,
    ActionDefinitions[draft.actionType].validation.actor === 'participants' ? 'blockers' : 'actor');
  if (draft.actorId && ActionDefinitions[draft.actionType].primaryFields.includes('recipient')) return focusField(next, 'recipient');
  return next;
}

/** @param {ActionDraft} draft @param {Side} side @param {{x:number,y:number}} point */
export function pickPosition(draft, side, point) {
  const zone = zoneAt(side, point);
  return pickLocation(draft, { side, zone, ...coordinates(point), ...(zone === null ? { out: true } : {}) });
}

/** Zone-only keyboard selection never supplies a zone centre as an observed point. */
export function pickZone(draft, side, zone) {
  const old = draft.activeField === 'landing' ? { side: 'home', zone: draft.landingZone } : draft[draft.activeField];
  return pickLocation(draft, old?.zone === zone && old.side === side ? null : { side, zone });
}

/** @param {ActionDraft} draft */
export function readyToRecord(draft) {
  return Boolean(draft.actionType && (draft.teamId === 'away' || draft.actorId || draft.teamFault ||
    draft.blockerIds?.length || ActionDefinitions[draft.actionType].validation.actor === 'optional'));
}

/** Resolve only the active field. Zero is a quality, never an omitted value.
 * @param {ActionDraft} draft @param {string} digit @param {string} field */
export function optionShortcut(draft, digit, field) {
  if (!draft.actionType || !/^[0-9]$/.test(digit)) return null;
  const keys = ActionDefinitions[draft.actionType].shortcuts[field];
  const value = keys ? keys[digit] : Object.keys(choicesFor(draft.actionType, field, draft.teamId))[Number(digit) - 1];
  return value ? { field, value } : null;
}

/** Only explicit observations cross the boundary to the event journal.
 * @param {ActionDraft} draft @returns {import('./events.js').EventInput} */
export function draftInput(draft) {
  requireValid(readyToRecord(draft), 'Sélectionnez le joueur ou précisez le geste collectif.');
  const { teamId, actorId, actionType, technique, quality, outcome, recipientId, origin, destination,
    observedPosition, blockerIds, teamFault, attackType, landingZone, touchedBy } = draft;
  const details = Object.fromEntries(Object.keys(emptyDetails).map(key => [key, draft[key] ?? null]));
  const input = { ...details, teamId, playerId: actorId, actionType, technique, quality, outcome, recipientId, teamFault,
    originZone: origin?.zone ?? null, originSide: origin?.side ?? null, targetZone: destination?.zone ?? null,
    targetSide: destination?.side ?? null, observedPosition: observedPosition && { ...observedPosition },
    originPosition: coordinates(origin), targetPosition: coordinates(destination), targetOut: destination?.out ?? null,
    landingPosition: coordinates(draft.landingPosition), blockerIds: blockerIds && [...blockerIds], attackType, landingZone, touchedBy };
  const { actorId: actorSource, ...fieldSources } = draft.fieldSources ?? {};
  for (const [field, value] of Object.entries(input)) {
    if (value != null) fieldSources[field] ??= 'MANUAL';
  }
  if (actorId && actorSource) fieldSources.playerId = actorSource;
  return { ...input, fieldSources };
}

/** Validate a partial selection independently of the stricter rules for committing a gesture.
 * @param {ActionDraft} draft @param {string[]} playerIds Players currently on our court. */
export function validateDraft(draft, playerIds) {
  const valid = condition => requireValid(condition, 'Brouillon de saisie incorrect.');
  valid(draft && typeof draft === 'object');
  draft = restoreDraft(draft);
  validateSources(draft.fieldSources);
  valid(draft.suggestedActorId == null || (!draft.actorId && draft.teamId === 'home' && playerIds.includes(draft.suggestedActorId)));
  const { actionType, teamId, actorId, recipientId, blockerIds, teamFault, activeField, attackType } = draft;
  const empty = createDraft(actionType, teamId);
  valid(Object.keys(empty).every(key => Object.hasOwn(draft, key)));
  valid(actionType === null || typeof actionType === 'string');
  valid(['actor', 'recipient', 'blockers', 'origin', 'destination', 'landing', 'touch', 'blockTouchId', 'observedPosition'].includes(activeField));
  valid(draft.interactionMode === focusField(empty, activeField).interactionMode);
  if (!actionType) {
    valid(Object.keys(empty).every(key => draft[key] === empty[key]));
    return;
  }
  valid(draft.interactionMode !== 'VIEW_ONLY');
  valid(draft.technique === null || (typeof draft.technique === 'string' && Object.hasOwn(techniques[actionType], draft.technique)));
  for (const field of ['quality', 'outcome', ...detailKeys]) {
    if (draft[field] !== null) toggleOption(draft, field, draft[field]);
  }
  valid(validAttackType(actionType, teamId, attackType));
  const home = teamId === 'home';
  const opponentBall = !home && ActionDefinitions[actionType].opponentFields.includes('touch');
  valid(actorId === null || (home && playerIds.includes(actorId)));
  valid(recipientId === null || (home && allowsRecipient(actionType) && actorId !== recipientId && playerIds.includes(recipientId)));
  valid(teamFault === null || (teamFault === true && home && actionType === 'FAULT' && !actorId));
  valid(blockerIds === null || (Array.isArray(blockerIds) && home && actionType === 'BLOCK' && !actorId &&
    blockerIds.length === new Set(blockerIds).size && blockerIds.every(id => playerIds.includes(id))));
  valid(draft.blockersComplete === null || (draft.blockersComplete === true && blockerIds?.length));
  valid(draft.blockTouchId === null || (blockerIds?.includes(draft.blockTouchId) && draft.outcome !== 'NO_CONTACT'));
  valid(!blockerIds || blockerIds.length <= ActionDefinitions[actionType].validation.maxBlockers);
  valid(activeField !== 'observedPosition' || ActionDefinitions[actionType].courtModes.observedPosition);
  valid(draft.touchedBy === null || (opponentBall && playerIds.includes(draft.touchedBy)));
  const zone = n => Number.isInteger(n) && n >= 1 && n <= 6;
  valid(draft.landingZone === null || (opponentBall && zone(draft.landingZone)));
  if (draft.landingPosition !== null) {
    valid(coordinates(draft.landingPosition));
    validateSelection({ ...draft.landingPosition, side: 'home', zone: draft.landingZone });
  }
  if (draft.origin !== null) {
    valid(draft.origin?.side === teamId);
    validateSelection(draft.origin);
  }
  if (draft.destination !== null) validateSelection(draft.destination, true);
  const pos = draft.observedPosition;
  valid(pos === null || [pos?.x, pos?.y].every(n => Number.isFinite(n) && n >= 0 && n <= 9));
}
