import test from 'node:test';
import assert from 'node:assert/strict';
import { demo } from '../data/demo.js';
import { ActionDefinitions } from '../data/action-definitions.js';
import { confirmBlockers, createDraft, draftInput, pickPlayer, pickZone, toggleCollective, toggleOption } from '../src/core/action-draft.js';
import { autoRecord, clearField, defaults, forManualSave, inputDigit, nextDraft, pointDecision } from '../src/core/assistance.js';
import { presets, prepareDraft } from '../src/core/presets.js';
import { conflictMessage } from '../src/core/continuity.js';
import { correctionDraft, correctionPatch } from '../src/core/quick-edit.js';
import { preferences, shortcutFor } from '../src/core/shortcuts.js';
import { resultInput } from '../src/core/results.js';
import { changePlayer, correctEvent, courtFor, createMatch, LiberoReturnRequired, logEvent, reopenLastRally, validatePoint } from '../src/core/match.js';
import { undo } from '../src/core/rally.js';
import { matchIdentity, parseMatch, restoreSession, serializeMatch, snapshot } from '../src/storage/archive.js';
import { matchTables } from '../src/storage/csv.js';
import { summarizeActions } from '../src/stats/observations.js';

const [setter, outside, middle, , receiver] = demo.lineups.home;
const start = (serving = 'away') => createMatch({ ...demo, serving });
const context = session => ({
  players: courtFor(session.current, 'home').map(({ player, post }) => ({ ...player, post })),
  set: session.current.set, teamName: demo.teams.home.name,
});
const pending = session => nextDraft(presets(), context(session));
const chosen = type => pickPlayer(createDraft(type), setter);
const save = session => snapshot(matchIdentity(), session, { defense: null, reception: null, revisions: [] });
const restore = session => restoreSession(parseMatch(serializeMatch(save(session))));
const command = (session, draft, key) => {
  const hint = context(session).players.find(p => p.id === draft.suggestedActorId);
  const { winner, event } = resultInput(forManualSave(draft, hint), key);
  return { rallyId: session.current.set.rallyId, winner, finalEvent: event,
    inputBefore: { draft, keyboardField: 'quality' } };
};

const cases = {
  SERVICE: { win: ['ACE','home'], loss: ['FAULT','away'], play: ['IN_PLAY'] },
  RECEPTION: { play: ['IN_PLAY'], loss: ['FAULT','away'] },
  ATTACK: { win: ['WINNER','home'], loss: ['FAULT','away'], other: ['BLOCKED_POINT','away'], play: ['IN_PLAY'] },
  DIG: { other: ['IN_PLAY'], loss: ['FAULT','away'], play: ['IN_PLAY'] },
  BLOCK: { win: ['WINNER','home'], loss: ['FAULT','away'], other: ['SLOWED'], play: ['IN_PLAY'] },
  SET: { win: ['WINNER','home'], loss: ['FAULT','away'], play: ['IN_PLAY'] },
  FREE_BALL: { win: ['WINNER','home'], loss: ['FAULT','away'], play: ['IN_PLAY'] },
  FAULT: { loss: [null,'away'] },
};

for (const [type, results] of Object.entries(cases)) {
  test(type + ' · résultats, service, rotation, double validation, annulation et reprise', () => {
    assert.deepEqual(Object.keys(ActionDefinitions[type].quickResults).sort(), Object.keys(results).sort());
    for (const [key, [outcome, winner = null]] of Object.entries(results)) {
      const session = start(type === 'SERVICE' ? 'home' : 'away');
      const draft = type === 'SERVICE' ? pending(session) : chosen(type);
      const original = structuredClone(draft);
      const input = command(session, draft, key);
      assert.deepEqual(draft, original);
      assert.equal(input.finalEvent.outcome, outcome);
      if (outcome) assert.equal(input.finalEvent.fieldSources.outcome, 'MANUAL');
      assert.equal(input.winner, winner);
      const next = winner ? validatePoint(session, input) : logEvent(session, input.finalEvent);
      assert.equal(next.previous.length, 1);
      const { set } = next.current;
      if (winner) {
        assert.equal(set.score[winner], 1);
        assert.equal(set.serving, winner);
        assert.equal(set.rotations[winner].turn, Number(winner !== session.current.set.serving));
        assert.equal(set.rallies.length, 1);
        assert.equal(set.rallies[0].events.length, 1);
        assert.equal(set.rallies[0].events[0].outcome, outcome);
        assert.equal(validatePoint(next, input), next);
        assert.equal(pending(next).actionType, winner === 'home' ? 'SERVICE' : 'RECEPTION');
        assert.equal(set.events.length, 0);
      } else {
        assert.equal(set.rallies.length, 0);
        assert.deepEqual(set.score, session.current.set.score);
        assert.equal(set.events[0].outcome, outcome);
        assert.deepEqual(set.rotations, session.current.set.rotations);
      }
      const restored = restore(next);
      assert.deepEqual(restored, next);
      assert.deepEqual(undo(restored), session);
      assert.equal(matchTables(save(next)).events.length, 1);
    }
  });
}

test('cinq interactions avec les presets initiaux, quatre si le choix du destinataire valide la passe', () => {
  for (const accelerated of [false, true]) {
    let interactions = 0;
    function tap(operation) {
      interactions++;
      return operation();
    }
    const game = start();
    const receive = tap(() => pickPlayer(pending(game), receiver));
    const received = tap(() => logEvent(game, resultInput(receive, 'play').event));
    const draft = pending(received);
    assert.equal(draft.interactionMode, 'SELECT_RECIPIENT');
    const pass = tap(() => pickPlayer(draft, outside));
    const record = () => logEvent(received, draftInput(pass));
    const passed = autoRecord(draft, pass, defaults, { autoSave: accelerated }) ? record() : tap(record);
    const attack = pending(passed);
    const closed = tap(() => validatePoint(passed, command(passed, attack, 'win')));
    assert.equal(interactions, accelerated ? 4 : 5);
    const rally = closed.current.set.rallies[0];
    assert.deepEqual(rally.events.map(e => e.playerId), [receiver, setter, outside]);
    assert.deepEqual(rally.events.map(e => e.outcome), ['IN_PLAY', 'IN_PLAY', 'WINNER']);
    assert.equal(rally.events[2].quality, 'PERFECT');
    assert.equal(rally.events[2].fieldSources.quality, 'DERIVED');
    assert.equal(rally.events[2].fieldSources.playerId, 'CONTEXT');
    assert.equal(rally.events[2].targetZone, null);
    assert.equal(rally.events[1].fieldSources.quality, 'GENERAL');
    const restored = restore(closed);
    assert.deepEqual(undo(restored), passed);
    assert.deepEqual(restored.previous.at(-1).inputBefore.draft, attack);
    assert.equal(attack.quality, null);
    assert.equal(attack.outcome, 'IN_PLAY');
  }
});

test('la qualité suit uniquement les correspondances établies et protège les notes manuelles', () => {
  const game = start();
  for (const type of ['RECEPTION', 'DIG', 'ATTACK', 'BLOCK', 'SERVICE']) {
    const draft = pickPlayer(prepareDraft(createDraft(type), presets(), context(game)), setter);
    const { event } = resultInput(draft, 'loss');
    assert.equal(event.quality, 'FAULT');
    assert.equal(event.fieldSources.quality, 'DERIVED');
    const manual = toggleOption(draft, 'quality', 'POSITIVE');
    assert.throws(() => resultInput(manual, 'loss'), /incompatible/);
    assert.equal(manual.quality, 'POSITIVE');
    assert.equal(resultInput(clearField(manual, 'quality'), 'loss').event.quality, null);
    assert.throws(() => resultInput(toggleOption(draft, 'quality', 'FAULT'), 'play'), /incompatible/);
  }
  assert.equal(resultInput(chosen('SERVICE'), 'win').event.quality, null);
  assert.equal(resultInput(chosen('BLOCK'), 'win').event.quality, null);
  assert.equal(resultInput(chosen('ATTACK'), 'other').event.quality, 'FAULT');
  assert.equal(resultInput(chosen('DIG'), 'play').event.quality, null);
  const dig = resultInput(chosen('DIG'), 'other').event;
  assert.equal(dig.quality, 'NEUTRAL');
  assert.equal(dig.fieldSources.quality, 'MANUAL');
  const positive = toggleOption(chosen('DIG'), 'quality', 'POSITIVE');
  assert.equal(resultInput(positive, 'play').event.quality, 'POSITIVE');
  assert.throws(() => resultInput(positive, 'other'), /incompatible/);
  assert.throws(() => resultInput(toggleOption(chosen('ATTACK'), 'quality', 'PERFECT'), 'play'), /incompatible/);
});

test('correction après réouverture, note déduite recalculée et note manuelle signalée', () => {
  for (const manual of [true, false]) {
    const before = start();
    const draft = pickZone(chosen('ATTACK'), 'away', 5);
    const attack = manual ? toggleOption(draft, 'quality', 'PERFECT') : draft;
    const scored = validatePoint(before, command(before, attack, 'win'));
    const open = reopenLastRally(scored);
    const event = open.current.set.events[0];
    const correction = toggleOption(correctionDraft(event), 'outcome', 'FAULT');
    const fixed = correctEvent(open, event.eventId, correctionPatch(event, correction));
    const updated = fixed.current.set.events[0];
    assert.equal(updated.targetZone, 5);
    assert.equal(updated.quality, manual ? 'PERFECT' : 'FAULT');
    assert.equal(updated.fieldSources.quality, manual ? 'MANUAL' : 'DERIVED');
    assert.equal(Boolean(conflictMessage(updated)), manual);
    assert.deepEqual(restore(fixed), fixed);
    const replayed = validatePoint(fixed, { rallyId: fixed.current.set.rallyId, winner: 'away' });
    assert.equal(replayed.current.set.rallies[0].events.length, 1);
    assert.equal(replayed.current.set.score.home, 0);
    assert.equal(replayed.current.set.score.away, 1);
    const playing = correctEvent(fixed, event.eventId, { outcome: 'IN_PLAY' });
    assert.equal(playing.current.set.events[0].quality, manual ? 'PERFECT' : null);
    assert.deepEqual(restore(playing), playing);
  }
});

test('contre collectif, confirmation du libéro et conservation du contact réel inconnu', () => {
  const before = changePlayer(start(), 'home', { kind: 'libero', post: 5, playerId: 'home-6' });
  const draft = confirmBlockers(pickPlayer(pickPlayer(createDraft('BLOCK'), middle), outside));
  const input = command(before, draft, 'win');
  assert.throws(() => validatePoint(before, input), LiberoReturnRequired);
  assert.deepEqual(before.current.set.events, []);
  const after = validatePoint(before, { ...input, confirmReturn: true });
  const event = after.current.set.rallies[0].events[0];
  assert.equal(event.blockerCount, 2);
  assert.equal(event.playerId, null);
  assert.equal(event.blockTouchId, null);
  assert.equal(summarizeActions(after.current, 'home', middle).gestures, 0);
  assert.deepEqual(undo(restore(after)), before);
});

test('ace de fin de match, annulation exacte après reprise et contrôle du brouillon archivé', () => {
  const game = createMatch({ ...demo, rules: { setsToWin: 1, decidingTarget: 1, margin: 1 } });
  const service = toggleOption(pending(game), 'technique', 'FLOAT');
  const input = command(game, service, 'win');
  const finished = validatePoint(game, input);
  assert.equal(finished.current.winner, 'home');
  assert.equal(pending(finished).actionType, null);
  assert.equal(validatePoint(finished, input), finished);
  const restored = restore(finished);
  assert.deepEqual(restored.previous.at(-1).inputBefore.draft, service);
  assert.deepEqual(undo(restored), game);
  const bad = structuredClone(save(finished));
  bad.history.at(-1).inputBefore.draft.suggestedActorId = 'absent';
  assert.throws(() => restoreSession(bad), /Brouillon/);
});

test('geste incomplet, résultat hors contexte, faute collective et point sans attribution', () => {
  assert.throws(() => resultInput(createDraft('BLOCK'), 'win'));
  assert.throws(() => resultInput(createDraft('ATTACK', 'away'), 'win'));
  assert.throws(() => resultInput(chosen('DIG'), 'win'));
  const collective = resultInput(toggleCollective(createDraft('FAULT')), 'loss');
  assert.equal(collective.event.teamFault, true);
  assert.equal(collective.event.playerId, null);
  const game = logEvent(start(), draftInput(chosen('RECEPTION')));
  assert.equal(pointDecision(pending(game), 'INCLUDE'), 'POINT');
  const won = validatePoint(game, { rallyId: game.current.set.rallyId, winner: 'home' });
  const rally = won.current.set.rallies[0];
  assert.deepEqual(rally.events, game.current.set.events);
  assert.equal(rally.events[0].outcome, null);
  assert.equal(rally.endCause, null);
});

test('touches contextuelles personnalisables et priorité aux raccourcis des profils antérieurs', () => {
  assert.equal(shortcutFor({ key: 'w' }), 'result:win');
  assert.equal(shortcutFor({ key: 'z' }), 'result:loss');
  assert.equal(shortcutFor({ key: 'z', metaKey: true }), 'undo');
  assert.equal(shortcutFor({ key: 'k' }), 'result:play');
  assert.equal(shortcutFor({ key: 'K', shiftKey: true }), 'result:other');
  const { bindings } = preferences({ bindings: { won: ['W'] } });
  assert.equal(shortcutFor({ key: 'w' }, bindings), 'won');
  assert.notEqual(bindings['result:win'][0], 'W');
  assert.equal(shortcutFor({ key: 'w', shiftKey: true }, bindings), 'result:win');
  const game = start();
  const draft = inputDigit(pending(game), 'actor', '5', context(game).players, defaults).draft;
  assert.deepEqual(resultInput(draft, 'play'), resultInput(pickPlayer(pending(game), receiver), 'play'));
});
