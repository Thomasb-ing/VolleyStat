import { actionCodes, appendEvent, buildEvent, entryFor, isOpponentAttack, repeatsFault, reviseEvents, uniqueId } from './events.js';
import { attackTypes, commit, scoreRally, undo } from './rally.js';
import { changeLibero, createRotation, needsReturn, onCourt, requireValid, rotate, rotationName, substitute } from './rotation.js';

/** @typedef {'home'|'away'} Side */
/** @template T
 * @typedef {{home:T, away:T}} Sides */
/** @typedef {import('./rotation.js').Team} Team */
/** @typedef {import('./rotation.js').RotationState} RotationState */
/**
 * @typedef {object} Rules
 * @property {number} setsToWin
 * @property {number} target
 * @property {number} decidingTarget
 * @property {number} margin
 * @property {number} maxChanges
 * @property {boolean} strictChanges
 * @property {boolean} liberoServe
 * @property {boolean} liberoInterval
 * @property {boolean} middleOnly
 * @property {boolean} home51
 * @property {boolean} away51
 */
/**
 * @typedef {import('./events.js').GameEvent} GameEvent
 * @typedef {object} CompletedRally
 * @property {string} rallyId
 * @property {number} setNumber
 * @property {Sides<number>} scoreBefore
 * @property {Sides<number>} scoreAfter
 * @property {Side} serving
 * @property {Sides<RotationState>} rotationsBefore
 * @property {Sides<string|null>} rotationNames
 * @property {Sides<ReturnType<typeof onCourt>>} onCourt
 * @property {GameEvent[]} events
 * @property {Side} winner
 * @property {string|null} endCause
 * @property {string|null} tacticalVersion First known plan revision.
 * @property {string} timestamp First recorded action or validation time.
 * @property {string} endedAt
 */
/**
 * @typedef {object} SetState
 * @property {CompletedRally[]} rallies
 * @property {string} rallyId
 * @property {GameEvent[]} events
 * @property {string|null} endCause
 * @property {number} number
 * @property {number} target
 * @property {Side} firstServing
 * @property {Side} serving
 * @property {Sides<number>} score
 * @property {Sides<RotationState>} rotations
 * @property {import('./rally.js').Entry[]} entries
 * @property {Side|null} winner
 */
/**
 * @typedef {object} MatchState
 * @property {Sides<Team>} teams
 * @property {Rules} rules
 * @property {SetState} set
 * @property {SetState[]} completed Previous sets, excluding the current one.
 * @property {Sides<number>} setsWon
 * @property {Side|null} winner
 */
/** @typedef {import('./rally.js').Session<MatchState>} MatchSession */

export const defaultRules = Object.freeze({
  setsToWin: 3, target: 25, decidingTarget: 15, margin: 2,
  maxChanges: 6, strictChanges: true, liberoServe: false, liberoInterval: true,
  middleOnly: false, home51: true, away51: false,
});
export const sides = ['home', 'away'];

function checkSide(side) {
  requireValid(sides.includes(side), 'Choisissez une équipe.');
}

/** @param {Rules} rules @param {number} number */
export function isDeciding(rules, number) {
  return number === 2 * rules.setsToWin - 1;
}

/** @param {MatchState} state @returns {Side|null} */
export function suggestedFirstService({ set, rules }) {
  if (isDeciding(rules, set.number + 1)) return null;
  return set.firstServing === 'home' ? 'away' : 'home';
}

function newDraft(rallyId = uniqueId()) {
  return { rallyId, events: [], entries: [], endCause: null };
}

function prepareSet(teams, rules, number, lineups, serving, rallyId) {
  checkSide(serving);
  const rotations = {};
  for (const side of sides) {
    try {
      rotations[side] = createRotation(teams[side], lineups[side], rules[side + '51']);
    } catch (error) {
      throw new Error(`${teams[side].name || (side === 'home' ? 'Notre équipe' : 'Adversaire')} — ${error.message}`);
    }
  }
  const target = isDeciding(rules, number) ? rules.decidingTarget : rules.target;
  return { number, target, firstServing: serving, serving, score: { home: 0, away: 0 },
    rotations, rallies: [], ...newDraft(rallyId), winner: null };
}

/** @param {{teams:Sides<Team>, lineups:Sides<string[]>, serving:Side, rules?:Partial<Rules>}} options
 * @param {string} [rallyId] Original first rally when replaying an archive.
 * @returns {MatchSession} */
export function createMatch(options, rallyId) {
  const teams = structuredClone(options.teams);
  const rules = { ...defaultRules, ...options.rules };
  for (const [key, value] of Object.entries(defaultRules)) {
    if (typeof value === 'boolean') requireValid(typeof rules[key] === 'boolean', 'Option de jeu incorrecte.');
    else requireValid(Number.isSafeInteger(rules[key]) && rules[key] >= (key === 'maxChanges' ? 0 : 1),
      'Vérifiez les nombres de sets, de points et de remplacements.');
  }
  const set = prepareSet(teams, rules, 1, options.lineups, options.serving, rallyId);
  const ids = sides.flatMap(side => teams[side].players.map(p => p.id));
  requireValid(new Set(ids).size === ids.length, 'Les identifiants doivent être uniques pour tout le match.');
  const current = { teams, rules, set, completed: [], setsWon: { home: 0, away: 0 }, winner: null };
  return { current, previous: [] };
}

/** @param {MatchSession} session @param {Sides<string[]>} lineups @param {Side} serving @param {string} [rallyId] */
export function startNextSet(session, lineups, serving, rallyId) {
  const state = session.current;
  requireValid(state.set.winner && !state.winner, 'Impossible de démarrer un autre set.');
  const set = prepareSet(state.teams, state.rules, state.set.number + 1, lineups, serving, rallyId);
  return commit(session, { ...state, set, completed: [...state.completed, state.set] }, 'set');
}

/** @param {MatchState} state @param {Side} side */
export function courtFor(state, side) {
  return onCourt(state.teams[side], state.set.rotations[side]);
}

function checkActive({ set }) {
  requireValid(!set.winner, 'Ce set est terminé.');
}

// Observations can edit an attack without adding another row to the rally.
function rallyOrigin(session) {
  const start = session.previous.at(-1)?.rallyStart;
  return start?.set.rallyId === session.current.set.rallyId ? start : session.current;
}

function recordRallyStep(session, events, type, side) {
  const state = session.current;
  const entries = events.map((event, i) => event === state.set.events[i] ? state.set.entries[i] : entryFor(event));
  const set = { ...state.set, events, entries };
  return commit(session, { ...state, set }, type, side, rallyOrigin(session));
}

/** @param {MatchSession} session @param {import('./events.js').EventInput} input
 * @param {{eventId:string,timestamp:string}} [identity] Original identity during replay. */
export function logEvent(session, input, identity) {
  const state = session.current;
  checkActive(state);
  const events = state.set.events;
  if (!identity) requireValid(!repeatsFault(events.at(-1), input),
    'Faute déjà enregistrée comme résultat du geste précédent. Corrigez ce geste si nécessaire.');
  const event = buildEvent(state, input, {
    eventId: identity?.eventId ?? uniqueId(), timestamp: identity?.timestamp ?? new Date().toISOString(), sequenceIndex: events.length,
  }, { replay: Boolean(identity) });
  return recordRallyStep(session, appendEvent(events, event), isOpponentAttack(event) ? 'opponentAttack' : 'action', event.teamId);
}

/** @param {MatchSession} session @param {string} eventId @param {Partial<GameEvent>} fields
 * @param {{replay?:boolean}} [options] */
export function correctEvent(session, eventId, fields, { replay = false } = {}) {
  checkActive(session.current);
  const events = reviseEvents(session.current, eventId, fields, replay);
  if (!replay) {
    const before = session.current.set.events;
    const index = events.findIndex(item => item.eventId === eventId);
    for (const i of [index, index + 1]) {
      if (i > 0 && i < events.length && repeatsFault(events[i - 1], events[i])) {
        requireValid(repeatsFault(before[i - 1], before[i]), 'Cette correction compterait deux fois la même faute.');
      }
    }
  }
  return recordRallyStep(session, events, 'correction');
}

/** @param {MatchSession} session @param {string} eventId */
export function removeEvent(session, eventId) {
  checkActive(session.current);
  return recordRallyStep(session, reviseEvents(session.current, eventId, null), 'deletion');
}

/** @param {MatchSession} session @param {string|null} endCause */
export function setEndCause(session, endCause) {
  checkActive(session.current);
  const { current } = session;
  requireValid(endCause === null || (typeof endCause === 'string' && endCause.trim()), 'Cause de fin incorrecte.');
  const set = { ...current.set, endCause };
  return commit(session, { ...current, set }, 'cause', undefined, rallyOrigin(session));
}

/** @param {MatchSession} session @param {import('./rally.js').AttackType} attackType */
export function logOpponentAttack(session, attackType) {
  requireValid(attackTypes.includes(attackType), 'Origine de l’attaque inconnue.');
  return logEvent(session, { teamId: 'away', actionType: attackType === 'FREE_BALL' ? 'FREE_BALL' : 'ATTACK', attackType });
}

/** @param {MatchSession} session @param {{landingZone?:number|null,touchedBy?:string|null}} fields */
export function observeAttack(session, fields) {
  const attack = session.current.set.events.findLast(isOpponentAttack);
  requireValid(attack, 'Saisissez d’abord une attaque adverse.');
  return correctEvent(session, attack.eventId, fields);
}

/** @param {MatchSession} session @param {{action:string, player:string}} entry */
export function logAction(session, entry) {
  return logEvent(session, { ...entry, teamId: 'home', actionType: actionCodes[entry.action], playerId: entry.player });
}

/** @param {MatchSession} session @param {Side} side
 * @param {{kind:'libero', playerId:string|null, post?:number}|{kind:'substitution', playerId:string, post:number}} request */
export function changePlayer(session, side, request) {
  const state = session.current;
  checkActive(state);
  checkSide(side);
  const { set, rules } = state;
  requireValid(!set.events.length && !set.endCause, 'Changements entre deux échanges uniquement.');
  requireValid(['libero', 'substitution'].includes(request.kind), 'Changement inconnu.');
  const context = { team: state.teams[side], rotation: set.rotations[side], rules,
    rally: set.score.home + set.score.away, serving: set.serving === side };
  const rotation = request.kind === 'libero'
    ? changeLibero(context, request.playerId, request.post)
    : substitute(context, request.post, request.playerId);
  const next = { ...set, rotations: { ...set.rotations, [side]: rotation } };
  return commit(session, { ...state, set: next }, request.kind, side);
}

export class LiberoReturnRequired extends Error {}

/** Only reopen when no subsequent operation would be discarded.
 * @param {MatchSession} session */
export function reopenLastRally(session) {
  requireValid(session.previous.at(-1)?.type === 'point', 'Annulez d’abord les saisies intervenues depuis ce point.');
  const previous = undo(session);
  const event = session.previous.at(-1).finalEvent;
  return event ? logEvent(previous, event, event) : previous;
}

/** @typedef {{draft:import('./action-draft.js').ActionDraft, keyboardField?:string}} InputBefore
 * Optional undo data kept outside the rally and its observations.
 */
/** Idempotent command for UI, including deferred libero confirmation.
 * @param {MatchSession} session @param {{rallyId:string, winner:Side, confirmReturn?:boolean, tacticalVersion?:string|null, finalEvent?:import('./events.js').EventInput, inputBefore?:InputBefore}} command
 * @param {import('./events.js').GameEvent} [identity] Only for archive replay. */
export function validatePoint(session, command, identity) {
  requireValid(command.rallyId, 'Identifiant d’échange manquant.');
  if (command.rallyId !== session.current.set.rallyId) return session;
  if (!command.finalEvent) return awardPoint(session, command.winner, command);
  // Both calculations are immutable. Publish one transition only after both succeed.
  const staged = logEvent(session, command.finalEvent, identity);
  const scored = awardPoint(staged, command.winner, command);
  const point = { ...scored.previous.at(-1), before: session.current, finalEvent: staged.current.set.events.at(-1) };
  if (command.inputBefore) point.inputBefore = command.inputBefore;
  return { current: scored.current, previous: [...session.previous, point] };
}

/** @param {MatchSession} session @param {Side} side
 * @param {{confirmReturn?:boolean,rallyId?:string,tacticalVersion?:string|null,nextRallyId?:string,endedAt?:string}} [options] */
export function awardPoint(session, side, { confirmReturn = false, rallyId, tacticalVersion = null, nextRallyId, endedAt = new Date().toISOString() } = {}) {
  const state = session.current;
  if (rallyId !== undefined && rallyId !== state.set.rallyId) return session;
  checkActive(state);
  checkSide(side);
  const { rules, teams } = state;
  const set = scoreRally(state.set, side);
  if (set.serving !== side) {
    const team = teams[side];
    let rotation = rotate(set.rotations[side]);
    if (needsReturn(team, rotation, true, rules)) {
      const { regular, player } = onCourt(team, rotation).find(item => item.player.role === 'LIBERO');
      if (!confirmReturn) {
        throw new LiberoReturnRequired(`${team.name} — Confirmer le point et le retour du n° ${regular.number} à la place du libéro n° ${player.number} ?`);
      }
      rotation = changeLibero({ team, rotation, rules, serving: true,
        rally: set.score.home + set.score.away }, null);
    }
    set.rotations = { ...set.rotations, [side]: rotation };
    set.serving = side;
  }

  const before = state.set;
  const names = team => rotationName(teams[team], before.rotations[team]);
  const rally = {
    rallyId: before.rallyId, setNumber: before.number, scoreBefore: before.score, scoreAfter: set.score,
    serving: before.serving, rotationsBefore: before.rotations, rotationNames: { home: names('home'), away: names('away') },
    onCourt: { home: courtFor(state, 'home'), away: courtFor(state, 'away') },
    events: before.events, winner: side, endCause: before.endCause,
    tacticalVersion: before.events.find(event => event.tacticalVersion)?.tacticalVersion ?? tacticalVersion,
    timestamp: before.events[0]?.timestamp ?? endedAt, endedAt,
  };
  Object.assign(set, newDraft(nextRallyId), { rallies: [...before.rallies, rally] });
  const next = { ...state, set };
  const other = side === 'home' ? 'away' : 'home';
  if (set.score[side] >= set.target && set.score[side] - set.score[other] >= rules.margin) {
    set.winner = side;
    next.setsWon = { ...state.setsWon, [side]: state.setsWon[side] + 1 };
    if (next.setsWon[side] === rules.setsToWin) next.winner = side;
  }
  return commit(session, next, 'point', side, rallyOrigin(session));
}
