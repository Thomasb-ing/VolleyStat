import { isAutomatic, manualValue } from './field-sources.js';
import { ActionDefinitions, fieldsFor, detailKeys } from '../../data/action-definitions.js';
import { anticipateNext, prepareDraft } from './presets.js';
import { suggestNext } from './events.js';
import { createDraft, destinationSide, focusField, optionShortcut, pickLocation, pickPlayer, readyToRecord, toggleOption } from './action-draft.js';
import { requireValid } from './rotation.js';

/** @typedef {import('./action-draft.js').ActionDraft} ActionDraft
 * @typedef {'EXPRESS'|'ASSISTE'|'DETAILLE'} Profile
 * @typedef {{profile:Profile, advance:boolean, skipFilled:boolean, autoSave:boolean, pointPolicy:'ASK'|'INCLUDE'}} Assistance
 * @typedef {{draft:ActionDraft, field:string}} Selection Keyboard focus and court tool are independent.
 */
export const profiles = { EXPRESS: 'Express', ASSISTE: 'Assisté', DETAILLE: 'Détaillé' };
export const defaults = { profile: 'ASSISTE', advance: true, skipFilled: false, autoSave: false, pointPolicy: 'ASK' };

const observations = ['recipientId', 'blockerIds', 'teamFault', 'technique', 'quality', 'outcome',
  'attackType', 'origin', 'destination', 'observedPosition', 'landingZone', 'touchedBy', ...detailKeys];

/** No suggestion or cursor movement ever makes a draft dirty. */
export function hasInput(draft) {
  return draft.teamId === 'away' || draft.actionType === 'UNKNOWN' || Boolean(draft.actorId) || observations.some(key =>
    !isAutomatic(draft.fieldSources?.[key]) && draft[key] != null);
}

/** @returns {'POINT'|'ASK'|'INCLUDE'|'INCOMPLETE'} */
export function pointDecision(draft, policy) {
  if (!hasInput(draft)) return 'POINT';
  if (!readyToRecord(draft)) return 'INCOMPLETE';
  return policy === 'INCLUDE' ? 'INCLUDE' : 'ASK';
}

/** Only an explicit save can accept an indicated actor. Never called by automatic scoring. */
export function forManualSave(draft, suggestion) {
  if (readyToRecord(draft) || !suggestion || (!hasInput(draft) && draft.suggestedActorId !== suggestion.id) || suggestion.id === draft.recipientId) return draft;
  return acceptActor(draft, suggestion);
}

/** Confirming a displayed hint retains its provenance. Selecting any jersey is manual. */
export function acceptActor(draft, suggestion) {
  const next = pickPlayer(focusField(draft, 'actor'), suggestion.id);
  next.fieldSources.actorId = draft.fieldSources?.actorId ?? 'CONTEXT';
  return next;
}

export function autoSaveEnabled(settings, preset) {
  return preset?.autoSave ?? (settings.profile === 'EXPRESS' && settings.autoSave);
}

export function autoRecord(previous, next, settings, preset) {
  if (next.teamId !== 'home' || next.actionType !== previous.actionType) return false;
  if (!autoSaveEnabled(settings, preset)) return false;
  if (next.actionType === 'SET') return Boolean(next.recipientId && previous.recipientId !== next.recipientId &&
    (next.actorId || next.suggestedActorId));
  if (next.actionType === 'BLOCK') return preset?.autoSave === true && !previous.blockersComplete && Boolean(next.blockersComplete);
  if (next.teamFault) return preset?.autoSave === true && !previous.teamFault;
  return !previous.actorId && Boolean(next.actorId);
}

/** @param {ActionDraft} draft @param {Profile} profile */
export function inputOrder(draft, profile) {
  const def = ActionDefinitions[draft.actionType];
  if (!def) return [];
  const { primary } = fieldsFor(def.id, draft.teamId);
  const local = draft.teamId === 'home';
  let order = def.keyboardOrder.filter(key => local || primary.includes(key) || key === 'record');
  if (profile === 'EXPRESS') order = order.filter(key => ['actor', 'blockers', 'recipient', 'record'].includes(key));
  if (profile === 'DETAILLE') {
    const extras = primary.filter(key => !order.includes(key) && Object.keys(def.options[key] ?? {}).length);
    order.splice(-1, 0, ...extras);
  }
  return order;
}

/**
 * Open the court tool for the next observed contact without confirming a proposed author.
 * @param {import('./presets.js').Presets} config @param {import('./presets.js').Context} context
 */
export function nextDraft(config, context) {
  const { set } = context;
  if (!anticipateNext(set, config)) return createDraft();
  const type = suggestNext(set).actions[0];
  if (!type) return createDraft();
  const draft = prepareDraft({ ...createDraft(type), fieldSources: { actionType: 'CONTEXT' } }, config, context);
  if (!draft.suggestedActorId) return draft;
  const last = set.events.at(-1);
  if (type === 'SET' && ['RECEPTION', 'DIG'].includes(last?.actionType) && last.outcome === 'IN_PLAY') {
    return focusField(draft, 'recipient');
  }
  if (type === 'SERVICE' || type === 'ATTACK') return focusField(draft, 'destination');
  return draft;
}

/** Skip only on automatic advancement. Tab always visits the complete path. */
export function skipFilled(draft, field, profile) {
  const order = inputOrder(draft, profile);
  const index = order.indexOf(field);
  if (index < 0) return field;
  return order.slice(index).find(key => {
    if (key === 'actor') return !draft.actorId && !draft.suggestedActorId;
    if (key === 'recipient') return !draft.recipientId;
    return key === 'record' || draft[key] == null;
  }) ?? 'record';
}

export function firstField(draft, profile, suggestion, skip = false) {
  const order = inputOrder(draft, profile);
  if (!order.length) return '';
  if (draft.actionType === 'SET' && draft.activeField === 'recipient' && !draft.recipientId) return 'recipient';
  const proposed = suggestion && (draft.actionType === 'SERVICE' ||
    (draft.actionType === 'ATTACK' && draft.fieldSources?.actionType === 'CONTEXT'));
  const field = proposed && profile !== 'EXPRESS' ? 'technique' : order[0];
  return skip ? skipFilled(draft, field, profile) : field;
}

/** Activate the associated tool only for fields that actually address the SVG. */
export function selectField(draft, field) {
  const tool = ActionDefinitions[draft.actionType]?.courtModes[field];
  if (tool && draft.activeField !== field) draft = focusField(draft, field);
  return { draft, field };
}

/** Return null at either end so Tab can leave the console. */
export function moveField(draft, field, profile, step) {
  const order = inputOrder(draft, profile);
  const secondary = fieldsFor(draft.actionType, draft.teamId).secondary;
  // Only explicitly entering an extra field adds this branch to navigation.
  if (secondary.includes(field)) order.splice(-1, 0, ...secondary);
  const index = order.indexOf(field);
  const target = index < 0 ? (step > 0 ? 'record' : order.at(-2)) : order[index + step];
  return target ? selectField(draft, target) : null;
}

/** The participant list has no implicit last member. Tab explicitly finishes the list. */
export function afterSelection(draft, field, settings) {
  if (field === 'blockers' || !settings.advance) return selectField(draft, field);
  const next = moveField(draft, field, settings.profile, 1);
  if (!next) return { draft, field };
  if (settings.skipFilled && !['actor', 'blockers'].includes(field)) {
    return selectField(next.draft, skipFilled(next.draft, next.field, settings.profile));
  }
  return next;
}

/**
 * Re-evaluate the individual choices before skipping prefilled fields. The numeric cursor
 * and the SVG tool may be on different fields while the statistician changes the actor.
 * @param {ActionDraft} previous @param {Selection} selection @param {Assistance} settings
 * @param {import('./presets.js').Presets} config @param {import('./presets.js').Context} context
 */
export function refreshSelection(previous, selection, settings, config, context) {
  const { draft, field } = selection;
  if (previous.actorId === draft.actorId && previous.blockerIds === draft.blockerIds &&
      previous.teamFault === draft.teamFault && previous.recipientId === draft.recipientId) return selection;
  const refreshed = prepareDraft(draft, config, context);
  if (settings.advance && settings.skipFilled && previous.actorId !== draft.actorId) {
    return selectField(refreshed, skipFilled(refreshed, field, settings.profile));
  }
  return { draft: refreshed, field };
}

/** @param {ActionDraft} draft @param {string} field @param {string} digit
 * @param {Array<{id:string,post:number}>} players @param {Assistance} settings @returns {Selection} */
export function inputDigit(draft, field, digit, players, settings) {
  const def = ActionDefinitions[draft.actionType];
  requireValid(def && /^[0-9]$/.test(digit), 'Choisissez un geste.');
  let next;
  if (['actor', 'recipient', 'blockers', 'blockTouchId', 'touch'].includes(field)) {
    const player = players.find(p => p.post === Number(digit));
    requireValid(player, 'Poste attendu de 1 à 6.');
    next = pickPlayer(focusField(draft, field), player.id);
  } else if (['origin', 'destination', 'landing'].includes(field)) {
    const side = field === 'origin' ? draft.teamId : field === 'landing' ? 'home' : destinationSide(draft);
    next = pickLocation(focusField(draft, field), { side, zone: Number(digit) });
  } else {
    const choice = optionShortcut(draft, digit, field);
    requireValid(choice, 'Chiffre indisponible pour ce champ.');
    const { value } = choice;
    next = draft[field] === value ? manualValue(draft, field, value) : toggleOption(draft, field, value);
  }
  return afterSelection(next, field, settings);
}

export function clearField(draft, field) {
  const def = ActionDefinitions[draft.actionType];
  if (!def) return draft;
  if (field === 'recipient') return { ...draft, recipientId: null };
  if (field === 'touch') return { ...draft, touchedBy: null };
  if (field === 'landing') return { ...draft, landingZone: null, landingPosition: null };
  if (['origin', 'destination', 'observedPosition', 'blockTouchId'].includes(field) || Object.hasOwn(def.options, field)) {
    return manualValue(draft, field, null);
  }
  return draft;
}
