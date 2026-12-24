import { ActionDefinitions, qualityNumber } from '../../data/action-definitions.js';
import { draftInput } from './action-draft.js';
import { isAutomatic } from './field-sources.js';
import { requireValid } from './rotation.js';

/** @typedef {import('./action-draft.js').ActionDraft} ActionDraft
 * @typedef {import('./events.js').GameEvent} GameEvent
 * @typedef {{winner:'home'|'away'|null, event:import('./events.js').EventInput}} ResultInput
 */

function resultRule({ actionType, outcome }) {
  if (outcome == null) return;
  const results = ActionDefinitions[actionType]?.quickResults ?? {};
  return Object.values(results).find(r => !r.explicitGrade && r.outcome === outcome);
}

/** A 0 denotes failure. For attacks only, a 4 specifically denotes a winning hit. */
export function gradeConflict(event, result = resultRule(event)) {
  const { quality, actionType } = event;
  if (!result || quality == null) return '';
  const incompatible = result.grade ? quality !== result.grade :
    quality === 'FAULT' || (actionType === 'ATTACK' && quality === 'PERFECT');
  return incompatible ? 'Note ' + qualityNumber(quality) + ' incompatible avec « ' + result.label + ' ».' : '';
}

/** Resolve a conscious result choice, separately from editing the outcome field.
 * The caller confirms the displayed author using the ordinary manual-save path.
 * @param {ActionDraft} draft @param {string} key @returns {ResultInput} */
export function resultInput(draft, key) {
  const def = ActionDefinitions[draft.actionType];
  requireValid(draft.teamId === 'home' && def && Object.hasOwn(def.quickResults, key),
    'Résultat indisponible pour ce geste.');
  const result = def.quickResults[key];
  const event = draftInput(draft);
  if (result.outcome === null) return { winner: result.winner, event };
  event.outcome = result.outcome;
  event.fieldSources.outcome = 'MANUAL';

  const { fieldSources } = event;
  const source = fieldSources.quality;
  const conflict = gradeConflict(event, result);
  requireValid(!conflict || isAutomatic(source) || source === 'DERIVED',
    conflict + ' Corrigez ou effacez la note avant de valider.');
  if (result.grade && (result.explicitGrade || source !== 'MANUAL')) {
    event.quality = result.grade;
    fieldSources.quality = result.explicitGrade ? 'MANUAL' : 'DERIVED';
  } else if (conflict) {
    event.quality = null;
    delete fieldSources.quality;
  }
  return { winner: result.winner, event };
}

/** A corrected result must not leave the old derived grade behind. Never grade an
 * ordinary historical observation or overwrite a separately edited grade.
 * @param {GameEvent} previous @param {GameEvent} event New, unpublished event. */
export function reviseDerivedGrade(previous, event) {
  if (previous.fieldSources?.quality !== 'DERIVED' || event.fieldSources?.quality !== 'DERIVED' ||
    (previous.actionType === event.actionType && previous.outcome === event.outcome)) return;
  event.quality = resultRule(event)?.grade ?? null;
  if (!event.quality) delete event.fieldSources.quality;
}
