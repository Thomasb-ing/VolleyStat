import { ActionDefinitions, qualityNumber } from '../../data/action-definitions.js';
import { repeatsFault } from '../core/events.js';

/** Recomputed for the journal and CSV. No score, quality or contact is inferred from another gesture.
 * @param {import('../core/events.js').GameEvent} event
 * @param {import('../core/events.js').GameEvent} [previous] Within the same rally only. */
export function observationStats(event, previous) {
  const block = event.actionType === 'BLOCK';
  return {
    qualityScore: qualityNumber(event.quality),
    blockerCount: block && event.blockersComplete ? event.blockerIds.length : null,
    blockContactPlayerId: block ? event.blockTouchId ?? null : null,
    countsAsFault: event.actionType === 'FAULT' ? !repeatsFault(previous, event) :
      event.outcome == null || event.outcome === 'UNKNOWN' ? null : event.outcome === 'FAULT',
  };
}

/** @typedef {Record<string,number>} Frequencies */
/**
 * @typedef {object} GestureCounts
 * @property {number} total
 * @property {Frequencies} qualities Numeric grades, including zero, only when observed
 * @property {Frequencies} outcomes
 * @property {Frequencies} techniques
 * @property {Record<string,Frequencies>} details Separate distributions for the observed optional fields
 */
function count(frequencies, value) {
  if (value != null) frequencies[value] = (frequencies[value] ?? 0) + 1;
}

/** @param {import('../core/match.js').MatchState} match @param {'home'|'away'} teamId @param {string|null} playerId
 * @returns {{gestures:number,faults:number,blockParticipations:number,blockContacts:number,byAction:Record<string,GestureCounts>}} */
export function summarizeActions(match, teamId = 'home', playerId = null) {
  const summary = { gestures: 0, faults: 0, blockParticipations: 0, blockContacts: 0, byAction: {} };
  for (const set of [...match.completed, match.set]) {
    for (const { events } of [...set.rallies, set]) {
      events.forEach((event, index) => {
        if (event.teamId !== teamId) return;
        const stats = observationStats(event, events[index - 1]);
        if (playerId === null) summary.blockParticipations += event.blockerIds?.length ?? 0;
        else if (event.blockerIds?.includes(playerId)) summary.blockParticipations++;
        if (stats.blockContactPlayerId && (!playerId || playerId === stats.blockContactPlayerId)) summary.blockContacts++;
        if (playerId && playerId !== event.playerId && playerId !== stats.blockContactPlayerId) return;
        if (event.actionType === 'FAULT' && !stats.countsAsFault) return;
        summary.gestures++;
        if (stats.countsAsFault) summary.faults++;
        const row = summary.byAction[event.actionType] ??= { total: 0, qualities: {}, outcomes: {}, techniques: {}, details: {} };
        row.total++;
        count(row.qualities, stats.qualityScore);
        count(row.outcomes, event.outcome);
        count(row.techniques, event.technique);
        const definition = ActionDefinitions[event.actionType];
        for (const field of definition.secondaryFields) {
          if (definition.options[field] && event[field] != null) {
            count(row.details[field] ??= {}, event[field]);
          }
        }
        if (stats.blockerCount != null) count(row.details.blockerCount ??= {}, stats.blockerCount);
      });
    }
  }
  return summary;
}
