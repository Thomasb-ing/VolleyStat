import { ActionDefinitions, definitions, choicesFor } from '../../data/action-definitions.js';
import { suggestedActor } from './action-draft.js';

/** @typedef {import('./action-draft.js').ActionDraft} ActionDraft
 * @typedef {'MANUAL'|'CONTEXT'|'INDIVIDUAL'|'GENERAL'|'DERIVED'} FieldSource
 * @typedef {Record<string,FieldSource>} FieldSources
 * @typedef {{technique?:string|null,quality?:string|null,outcome?:string|null}} Options
 * Missing individual keys inherit. An explicit null disables inheritance.
 * @typedef {Options & {actor:string|null,autoSave:boolean|null,anticipate:boolean}} ActionPreset
 * actor is CONTEXT, a scoped roster key, or null. A null autoSave follows the input profile.
 * @typedef {{general:Record<string,ActionPreset>,individual:Record<string,Record<string,Options>>}} Presets
 * @typedef {{players:Array, set:import('./match.js').SetState, teamName:string}} Context
 */
export const presetFields = ['technique', 'quality', 'outcome'];
export const presetActions = definitions.filter(def => def.shortcut);
// Roster IDs such as home-0 may also be used by a different team.
export const rosterKey = (teamName, playerId) => JSON.stringify([teamName, playerId]);

/** Fresh defaults, also used to reset settings and validate persisted choices against the current catalogue.
 * @param {Partial<Presets>} [saved] @returns {Presets} */
export function presets(saved) {
  const general = {};
  const individual = {};
  for (const { id, validation, preset } of presetActions) {
    const rules = saved?.general?.[id];
    const action = general[id] = {
      actor: validation.suggest ? 'CONTEXT' : null,
      autoSave: typeof rules?.autoSave === 'boolean' ? rules.autoSave : null,
      anticipate: rules?.anticipate !== false,
    };
    if (rules?.actor === null || (validation.actor !== 'participants' && typeof rules?.actor === 'string'
      && rules.actor.startsWith('['))) action.actor = rules.actor;
    for (const field of presetFields) {
      const value = rules?.[field];
      action[field] = value === undefined ? preset[field] ?? null :
        typeof value === 'string' && Object.hasOwn(choicesFor(id, field), value) ? value : null;
    }
  }
  for (const [key, actions] of Object.entries(saved?.individual ?? {})) {
    if (!key.startsWith('[')) continue;
    for (const { id } of presetActions) {
      for (const field of presetFields) {
        const value = actions?.[id]?.[field];
        if (value === null || (typeof value === 'string' && Object.hasOwn(choicesFor(id, field), value))) {
          individual[key] ??= {};
          individual[key][id] ??= {};
          individual[key][id][field] = value;
        }
      }
    }
  }
  return { general, individual };
}

/** A proposed actor remains separate from the confirmed actor, including in an interrupted draft.
 * @param {ActionDraft} draft @param {Presets} config @param {Context} context */
export function prepareDraft(draft, config, { players, set, teamName }) {
  const { actionType, actorId } = draft;
  const rules = config.general[actionType];
  if (!rules || draft.teamId !== 'home' || set.winner) return draft;
  const sources = { ...draft.fieldSources };
  const next = { ...draft, fieldSources: sources, suggestedActorId: null };
  if (actorId) sources.actorId ??= 'MANUAL';
  else {
    delete sources.actorId;
    if (rules.actor && !draft.teamFault && ActionDefinitions[actionType].validation.actor !== 'participants') {
      const contextual = rules.actor === 'CONTEXT';
      const hint = contextual ? suggestedActor(draft, players, set) :
        players.find(p => rosterKey(teamName, p.id) === rules.actor);
      if (hint && hint.id !== draft.recipientId) {
        next.suggestedActorId = hint.id;
        sources.actorId = contextual ? 'CONTEXT' : 'GENERAL';
      }
    }
  }
  const id = actorId ?? next.suggestedActorId ?? (draft.blockerIds?.length === 1 ? draft.blockerIds[0] : null);
  const own = id && config.individual[rosterKey(teamName, id)]?.[actionType];
  for (const field of presetFields) {
    // Older drafts with a value but no metadata also retain that value.
    if (sources[field] === 'MANUAL' || (!sources[field] && draft[field] != null)) continue;
    const specific = own && Object.hasOwn(own, field);
    let value = specific ? own[field] : rules[field];
    if (field === 'outcome' && value === 'NO_CONTACT' && draft.blockTouchId) value = null;
    next[field] = value ?? null;
    if (next[field] === null) delete sources[field];
    else sources[field] = specific ? 'INDIVIDUAL' : 'GENERAL';
  }
  return next;
}

/** A switch governs the follow-up to our gesture, never the start of a new rally. */
export function anticipateNext(set, config) {
  const last = set.events.at(-1);
  return last?.teamId !== 'home' || config.general[last.actionType]?.anticipate !== false;
}
