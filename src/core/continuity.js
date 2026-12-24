import { isAutomatic, eventSources } from './field-sources.js';
import { gradeConflict } from './results.js';

/** @typedef {import('./events.js').GameEvent} GameEvent
 * @typedef {{eventId:string, preset:string|null}} Continuation
 * The following observed event supplies evidence. Keep the prior preset for undoing that inference.
 */
const terminal = ['WINNER', 'ACE', 'FAULT', 'BLOCKED_POINT'];
const contacts = ['RECEPTION', 'DIG', 'SET', 'ATTACK', 'FREE_BALL'];

function confirmsPlay(event, next) {
  if (!next || next.rallyId !== event.rallyId) return false;
  if (event.teamId !== next.teamId) {
    // A receive or dig attempt may have failed. A preset is not proof of a successful return.
    if (!['IN_PLAY', 'DIRECT_RETURN'].includes(next.outcome) || isAutomatic(next.fieldSources?.outcome)
      || next.fieldSources?.outcome === 'DERIVED') return false;
    return event.actionType === 'SERVICE' && next.actionType === 'RECEPTION' ||
      ['ATTACK', 'FREE_BALL'].includes(event.actionType) && next.actionType === 'DIG';
  }
  if (['RECEPTION', 'DIG'].includes(event.actionType)) return ['SET', 'ATTACK', 'FREE_BALL'].includes(next.actionType);
  return event.actionType === 'SET' && next.actionType === 'ATTACK';
}

/** Re-evaluate only the two affected links. A manual clear and explicit UNKNOWN stay untouched.
 * @param {GameEvent} event @param {GameEvent} [next] */
function reconcile(event, next) {
  const evidence = event.continuation;
  const source = event.fieldSources?.outcome;
  const confirmed = event.contextVersion === 1 && next?.contextVersion === 1 && confirmsPlay(event, next);
  if (evidence) {
    if (confirmed && evidence.eventId === next.eventId) return event;
    if (confirmed) return { ...event, continuation: { ...evidence, eventId: next.eventId } };
    const { continuation, ...original } = event;
    original.fieldSources = { ...event.fieldSources };
    if (continuation.preset) original.fieldSources.outcome = continuation.preset;
    else {
      original.outcome = null;
      delete original.fieldSources.outcome;
    }
    return original;
  }
  if (!confirmed || source === 'MANUAL' || (event.outcome != null &&
    !(event.outcome === 'IN_PLAY' && isAutomatic(source)))) return event;

  const sources = event.fieldSources ?? Object.fromEntries(['teamId', 'actionType', 'playerId', 'technique', 'quality']
    .filter(key => event[key] != null).map(key => [key, 'MANUAL']));
  return { ...event, outcome: 'IN_PLAY',
    ...eventSources({ fieldSources: { ...sources, outcome: 'DERIVED' } }, event),
    continuation: { eventId: next.eventId, preset: source ?? null } };
}

/** @param {GameEvent[]} events @param {number} index Appended, removed or corrected event index. */
export function reconcilePlay(events, index) {
  const result = events.slice();
  for (const i of [index - 1, index]) {
    if (result[i]) result[i] = reconcile(result[i], result[i + 1]);
  }
  return result;
}

/** Advisory only. A gap in observation is possible. Never replace the statistician's values.
 * @param {GameEvent} event @param {GameEvent} [next] */
export function conflictMessage(event, next) {
  if (!event) return '';
  const gradeIssue = gradeConflict(event);
  if (gradeIssue) return gradeIssue;
  if (!next || !contacts.includes(next.actionType)) return '';
  // A failed attempt can describe the same winning serve or attack.
  if (event.teamId !== next.teamId && ['ACE', 'WINNER'].includes(event.outcome) &&
    ['RECEPTION', 'DIG'].includes(next.actionType) && !confirmsPlay(event, next)) return '';
  if (terminal.includes(event.outcome) || event.actionType === 'FAULT') {
    return 'Un geste suit une fin d’échange. Vérifiez le résultat.';
  }
  if (event.teamId !== next.teamId) return '';
  if (event.outcome === 'DIRECT_RETURN' && next.actionType === 'SET') {
    return 'Une passe de la même équipe suit un renvoi direct. Vérifiez le résultat.';
  }
  if (event.actionType === 'SET' && next.actionType === 'ATTACK' && event.recipientId &&
      next.playerId && event.recipientId !== next.playerId) {
    return 'Le destinataire et l’attaquant diffèrent. Vérifiez la passe.';
  }
  return '';
}
