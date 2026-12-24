import { ActionDefinitions } from '../../data/action-definitions.js';
import { createDraft, draftInput, focusField, pickPlayer } from './action-draft.js';
import { requireValid } from './rotation.js';

/** @typedef {import('./action-draft.js').ActionDraft} ActionDraft
 * @typedef {import('./events.js').GameEvent} GameEvent
 * @typedef {{eventId:string,draft:ActionDraft,keyboardField?:string}} QuickEdit Suspended live entry.
 */

/** Load observed data only, including historical blanks. No presets are run while editing.
 * @param {GameEvent} event @returns {ActionDraft} */
export function correctionDraft(event) {
  const draft = createDraft(event.actionType, event.teamId, event.attackType);
  const { playerId, ...sources } = event.fieldSources ?? {};
  draft.fieldSources = sources;
  if (event.teamId === 'home') {
    draft.actorId = event.playerId;
    if (playerId) sources.actorId = playerId;
  }
  for (const key of Object.keys(draft)) {
    if (key !== 'fieldSources' && event[key] != null) draft[key] = event[key];
  }
  if (event.originSide) draft.origin = { side: event.originSide, zone: event.originZone, ...event.originPosition };
  if (event.targetSide) draft.destination = { side: event.targetSide, zone: event.targetZone,
    ...event.targetPosition, ...(event.targetOut ? { out: true } : {}) };
  if (event.teamId === 'home' && event.actionType === 'SET' && event.playerId) return focusField(draft, 'recipient');
  return draft;
}

/** Changing a mislabeled gesture retains the observed author where the new type permits one. */
export function changeCorrectionType(event, type) {
  requireValid(event.teamId === 'home', 'Pour modifier le type adverse, utilisez la correction avancée.');
  const next = createDraft(type);
  return event.playerId && ActionDefinitions[type].validation.actor !== 'participants' ?
    pickPlayer(next, event.playerId) : next;
}

/** Patch only changed observations. Historical zones without a known side remain untouched.
 * @param {GameEvent} event @param {ActionDraft} draft */
export function correctionPatch(event, draft) {
  const before = draftInput(correctionDraft(event));
  const next = draftInput(draft);
  if (next.actionType !== event.actionType) return next;
  const patch = { fieldSources: { ...event.fieldSources } };
  for (const [key, value] of Object.entries(next)) {
    if (key === 'fieldSources') continue;
    if (JSON.stringify(value) !== JSON.stringify(before[key])) patch[key] = value;
    if (next.fieldSources[key] === 'MANUAL' && before.fieldSources[key] !== 'MANUAL') patch.fieldSources[key] = 'MANUAL';
  }
  return patch;
}
