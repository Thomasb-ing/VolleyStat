import { ActionDefinitions, fieldsFor, detailKeys } from '../../data/action-definitions.js';
import { destinationSide, focusField, optionShortcut, pickLocation, pickPlayer, readyToRecord, toggleOption } from './action-draft.js';
import { requireValid } from './rotation.js';

/** @typedef {import('./action-draft.js').ActionDraft} ActionDraft
 * @typedef {'EXPRESS'|'ASSISTE'|'DETAILLE'} Profile
 * @typedef {{profile:Profile, advance:boolean, autoSave:boolean, pointPolicy:'ASK'|'INCLUDE'}} Assistance
 * @typedef {{draft:ActionDraft, field:string}} Selection Keyboard focus and court tool are independent.
 */
export const profiles = { EXPRESS: 'Express', ASSISTE: 'Assisté', DETAILLE: 'Détaillé' };
export const defaults = { profile: 'ASSISTE', advance: true, autoSave: false, pointPolicy: 'ASK' };

const observations = ['actorId', 'recipientId', 'blockerIds', 'teamFault', 'technique', 'quality', 'outcome',
  'attackType', 'origin', 'destination', 'observedPosition', 'landingZone', 'touchedBy', ...detailKeys];

/** No suggestion or cursor movement ever makes a draft dirty. */
export function hasInput(draft) {
  return draft.teamId === 'away' || draft.actionType === 'UNKNOWN' || observations.some(key => draft[key] != null);
}

/** @returns {'POINT'|'ASK'|'INCLUDE'|'INCOMPLETE'} */
export function pointDecision(draft, policy) {
  if (!hasInput(draft)) return 'POINT';
  if (!readyToRecord(draft)) return 'INCOMPLETE';
  return policy === 'INCLUDE' ? 'INCLUDE' : 'ASK';
}

/** Only an explicit save can accept an indicated actor. Never called by automatic scoring. */
export function forManualSave(draft, suggestion) {
  if (readyToRecord(draft) || !suggestion || !hasInput(draft) || suggestion.id === draft.recipientId) return draft;
  return pickPlayer(focusField(draft, 'actor'), suggestion.id);
}

export function autoRecord(previous, next, settings) {
  return settings.profile === 'EXPRESS' && settings.autoSave && !previous.actorId && Boolean(next.actorId)
    && next.teamId === 'home' && next.actionType === previous.actionType;
}

/** @param {ActionDraft} draft @param {Profile} profile */
export function inputOrder(draft, profile) {
  const def = ActionDefinitions[draft.actionType];
  if (!def) return [];
  const { primary } = fieldsFor(def.id, draft.teamId);
  const local = draft.teamId === 'home';
  let order = def.keyboardOrder.filter(key => local || primary.includes(key) || key === 'record');
  if (profile === 'EXPRESS') order = order.filter(key => ['actor', 'blockers', 'record'].includes(key));
  if (profile === 'DETAILLE') {
    const extras = primary.filter(key => !order.includes(key) && Object.keys(def.options[key] ?? {}).length);
    order.splice(-1, 0, ...extras);
  }
  return order;
}

export function firstField(draft, profile, suggestion) {
  const order = inputOrder(draft, profile);
  return suggestion && draft.actionType === 'SERVICE' && profile !== 'EXPRESS' ? 'technique' : order[0] ?? '';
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
  return moveField(draft, field, settings.profile, 1) ?? { draft, field };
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
    next = draft[field] === value ? draft : toggleOption(draft, field, value);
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
    return { ...draft, [field]: null };
  }
  return draft;
}
