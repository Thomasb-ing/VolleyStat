import test from 'node:test';
import assert from 'node:assert/strict';
import { demo } from '../data/demo.js';
import { createDraft, draftInput, focusField, pickPlayer, toggleOption } from '../src/core/action-draft.js';
import { autoRecord, clearField, defaults, firstField, forManualSave, hasInput, inputDigit, moveField, nextDraft,
  pointDecision, refreshSelection, skipFilled } from '../src/core/assistance.js';
import { conflictMessage } from '../src/core/continuity.js';
import { changePlayer, correctEvent, courtFor, createMatch, logEvent, removeEvent, reopenLastRally, validatePoint } from '../src/core/match.js';
import { prepareDraft, presets, rosterKey } from '../src/core/presets.js';
import { changeCorrectionType, correctionDraft, correctionPatch } from '../src/core/quick-edit.js';
import { undo } from '../src/core/rally.js';
import { preferences, shortcutFor } from '../src/core/shortcuts.js';
import { matchIdentity, parseMatch, restoreSession, serializeMatch, snapshot } from '../src/storage/archive.js';

const [setter, outside, middle, opposite, other] = demo.lineups.home;
const start = (serving = 'away') => createMatch({ ...demo, serving });
const events = session => session.current.set.events;
const context = session => ({ set: session.current.set, teamName: demo.teams.home.name,
  players: courtFor(session.current, 'home').map(({ player, post }) => ({ ...player, post })) });
const pending = (session, config = presets()) => nextDraft(config, context(session));
const enter = (session, draft) => logEvent(session, draftInput(forManualSave(draft,
  context(session).players.find(p => p.id === draft.suggestedActorId))));
const play = (session, actionType, playerId, extra = {}) => logEvent(session, { actionType, teamId: 'home', playerId, ...extra });
const archive = (session, view = {}) => snapshot(matchIdentity(), session, { defense: null, reception: null, revisions: [] }, view);
const replay = session => restoreSession(parseMatch(serializeMatch(archive(session))));
const fast = { autoSave: true };

for (const type of ['RECEPTION', 'DIG']) {
  test(type + ' en jeu → passe directe au destinataire → presets de l’attaquant', () => {
    const config = presets();
    config.individual[rosterKey(demo.teams.home.name, outside)] = { ATTACK: { technique: 'TIP' } };
    const game = enter(start(), pickPlayer(prepareDraft(createDraft(type), config, context(start())), other));
    const pass = pending(game, config);
    assert.equal(pass.interactionMode, 'SELECT_RECIPIENT');
    assert.equal(pass.suggestedActorId, setter);
    assert.equal(pass.actorId, null);
    assert.equal(firstField(pass, 'ASSISTE'), 'recipient');
    assert.equal(pass.quality, 'PERFECT');
    assert.equal(pass.technique, 'TEN_FINGERS');
    assert.equal(hasInput(pass), false);
    assert.equal(pointDecision(pass, 'INCLUDE'), 'POINT');
    assert.equal(autoRecord(pass, pass, defaults, fast), false);
    const edited = toggleOption(pass, 'quality', 'NEGATIVE');
    assert.equal(autoRecord(pass, edited, defaults, fast), false);
    const click = pickPlayer(edited, outside);
    const keyboard = inputDigit(edited, 'recipient', '2', context(game).players, defaults).draft;
    assert.deepEqual(draftInput(click), draftInput(keyboard));
    assert.equal(autoRecord(edited, click, defaults, fast), true);
    assert.equal(autoRecord(edited, click, defaults, { autoSave: false }), false);
    assert.equal(events(game).length, 1);
    const passed = enter(game, click);
    const [received, logged] = events(passed);
    assert.equal(received.fieldSources.outcome, 'DERIVED');
    assert.equal(received.continuation.eventId, logged.eventId);
    assert.equal(logged.quality, 'NEGATIVE');
    assert.equal(logged.playerId, setter);
    assert.equal(logged.recipientId, outside);
    const hit = pending(passed, config);
    assert.equal(hit.suggestedActorId, outside);
    assert.equal(hit.technique, 'TIP');
    assert.equal(hit.fieldSources.technique, 'INDIVIDUAL');
    assert.equal(hit.quality, null);
    assert.equal(hit.destination, null);
    assert.equal(pointDecision(hit, 'INCLUDE'), 'POINT');
    const attacked = enter(passed, hit);
    assert.equal(events(attacked)[2].playerId, outside);
    assert.deepEqual(replay(attacked), attacked);
    assert.deepEqual(undo(attacked), passed);
  });
}

test('mauvaise réception, changement de passeur et passe du libéro en jeu', () => {
  const match = changePlayer(start(), 'home', { kind: 'libero', playerId: 'home-6', post: 6 });
  const received = play(match, 'RECEPTION', other, { quality: 'NEGATIVE', outcome: 'IN_PLAY' });
  const draft = pending(received);
  assert.throws(() => pickPlayer(draft, setter));
  const libre = pickPlayer(focusField(draft, 'actor'), 'home-6');
  assert.equal(autoRecord(draft, libre, defaults, fast), false);
  assert.equal(libre.interactionMode, 'SELECT_RECIPIENT');
  const changed = toggleOption(libre, 'technique', 'FOREARM');
  const target = pickPlayer(changed, setter);
  assert.equal(autoRecord(changed, target, defaults, fast), true);
  const game = enter(received, target);
  assert.equal(events(game)[0].quality, 'NEGATIVE');
  assert.equal(events(game)[1].tacticalRole, 'LIBERO');
  assert.equal(events(game)[1].technique, 'FOREARM');
  assert.equal(pending(game).suggestedActorId, setter);
  assert.equal(events(game).length, 2);
});

test('passeur remplacé, désactivation du joueur et de l’anticipation', () => {
  const match = changePlayer(start(), 'home', { kind: 'substitution', post: 1, playerId: 'home-8' });
  const game = play(match, 'DIG', middle, { outcome: 'IN_PLAY' });
  assert.equal(pending(game).suggestedActorId, 'home-8');
  const config = presets();
  config.general.SET.actor = null;
  assert.equal(pending(game, config).interactionMode, 'SELECT_ACTOR');
  config.general.DIG.anticipate = false;
  assert.equal(pending(game, config).actionType, null);
  const failed = play(match, 'RECEPTION', outside, { outcome: 'FAULT' });
  assert.equal(pending(failed).actionType, null);
  const direct = play(match, 'DIG', outside, { outcome: 'DIRECT_RETURN' });
  assert.notEqual(pending(direct).actionType, 'SET');
});

test('service après rotation, validation explicite des presets et navigation par Tab', () => {
  const initial = start();
  const match = validatePoint(initial, { rallyId: initial.current.set.rallyId, winner: 'home' });
  const config = presets();
  config.individual[rosterKey(demo.teams.home.name, outside)] = { SERVICE: { technique: 'TOPSPIN' } };
  const draft = pending(match, config);
  assert.equal(draft.suggestedActorId, outside);
  assert.equal(draft.technique, 'TOPSPIN');
  assert.equal(draft.interactionMode, 'SELECT_DESTINATION');
  assert.equal(firstField(draft, 'ASSISTE', { id: outside }, true), 'quality');
  assert.equal(moveField(draft, 'quality', 'ASSISTE', -1).field, 'technique');
  assert.equal(skipFilled(draft, 'technique', 'ASSISTE'), 'quality');
  assert.equal(hasInput(draft), false);
  const game = enter(match, draft);
  assert.equal(events(game)[0].playerId, outside);
  assert.equal(events(game)[0].targetZone, null);
  assert.equal(events(game)[0].fieldSources.playerId, 'CONTEXT');
  assert.equal(preferences({ skipFilled: true }).skipFilled, true);
  assert.equal(shortcutFor({ key: 'F4' }), 'quickEdit');
});

test('deuxième main et geste manquant sans passe inventée', () => {
  const game = enter(start(), pickPlayer(createDraft('RECEPTION'), outside));
  const attack = toggleOption(pickPlayer(createDraft('ATTACK'), setter), 'attackType', 'SETTER_DUMP');
  const dump = enter(game, toggleOption(attack, 'outcome', 'WINNER'));
  assert.deepEqual(events(dump).map(e => e.actionType), ['RECEPTION', 'ATTACK']);
  const receive = events(dump)[0];
  assert.equal(receive.outcome, 'IN_PLAY');
  for (const key of ['quality', 'technique', 'recipientId', 'targetZone', 'observedPosition']) assert.equal(receive[key], null);
  assert.equal(pending(dump).actionType, null);
  const gap = play(play(game, 'UNKNOWN', null), 'SET', setter);
  assert.equal(events(gap)[0].outcome, null);
  assert.equal(events(gap)[1].outcome, null);
  assert.equal(events(gap)[2].quality, null);
  assert.equal(pending(gap).suggestedActorId, null);
  assert.deepEqual(replay(gap), gap);
});

test('une tentative adverse ou une note seule ne confirme pas la continuité', () => {
  const game = play(start(), 'ATTACK', outside);
  const attempted = play(game, 'DIG', null, { teamId: 'away', quality: 'FAULT' });
  assert.equal(events(attempted)[0].outcome, null);
  const served = play(start('home'), 'SERVICE', setter);
  const received = play(served, 'RECEPTION', null, { teamId: 'away', outcome: 'IN_PLAY' });
  assert.equal(events(received)[0].fieldSources.outcome, 'DERIVED');
});

test('un ace ou une attaque gagnante accepte une tentative ratée et signale une poursuite explicite', () => {
  for (const [type, outcome, response] of [['SERVICE', 'ACE', 'RECEPTION'], ['ATTACK', 'WINNER', 'DIG']]) {
    const won = play(start('home'), type, setter, { outcome });
    const failed = play(won, response, null, { teamId: 'away', outcome: 'FAULT' });
    assert.equal(conflictMessage(...events(failed)), '');
    const continued = correctEvent(failed, events(failed)[1].eventId, { outcome: 'IN_PLAY' });
    assert.ok(conflictMessage(...events(continued)));
    assert.equal(events(continued)[0].outcome, outcome);
    assert.deepEqual(replay(continued), continued);
  }
});

test('contradictions signalées sans remplacement des observations ou des inconnues explicites', () => {
  for (const outcome of ['FAULT', 'DIRECT_RETURN']) {
    const game = play(play(start(), 'RECEPTION', outside, { outcome }), 'SET', setter);
    assert.equal(events(game)[0].outcome, outcome);
    assert.ok(conflictMessage(...events(game)));
  }
  const game = play(play(start(), 'SET', setter, { recipientId: outside }), 'ATTACK', middle);
  assert.match(conflictMessage(...events(game)), /destinataire/);
  assert.equal(events(game)[0].recipientId, outside);
  const empty = clearField(pickPlayer(pending(start()), outside), 'outcome');
  const after = play(enter(start(), empty), 'SET', setter);
  assert.equal(events(after)[0].outcome, null);
  assert.equal(events(after)[0].fieldSources.outcome, 'MANUAL');
});

test('correction rapide de la passe et actualisation des presets sans effacer une note manuelle', () => {
  const config = presets();
  config.individual[rosterKey(demo.teams.home.name, middle)] = { ATTACK: { technique: 'ROLL_SHOT' } };
  const game = play(start(), 'SET', setter, { recipientId: outside });
  const pendingHit = toggleOption(pending(game, config), 'quality', 'NEGATIVE');
  const pass = events(game)[0];
  const edit = pickPlayer(correctionDraft(pass), middle);
  const corrected = correctEvent(game, pass.eventId, correctionPatch(pass, edit));
  assert.equal(events(corrected).length, 1);
  assert.equal(events(corrected)[0].timestamp, pass.timestamp);
  assert.equal(events(corrected)[0].eventId, pass.eventId);
  const refreshed = prepareDraft(pendingHit, config, context(corrected));
  assert.equal(refreshed.suggestedActorId, middle);
  assert.equal(refreshed.technique, 'ROLL_SHOT');
  assert.equal(refreshed.quality, 'NEGATIVE');
  assert.equal(prepareDraft(pickPlayer(focusField(pendingHit, 'actor'), other), config, context(corrected)).actorId, other);
  const view = { draft: edit, quickEdit: { draft: pendingHit, eventId: pass.eventId, keyboardField: 'quality' } };
  assert.deepEqual(parseMatch(serializeMatch(archive(game, view))).view, view);
  assert.deepEqual(replay(corrected), corrected);
  assert.deepEqual(undo(corrected), game);
});

test('correction ou suppression de la preuve restitue le résultat précédent, même après réouverture', () => {
  const received = enter(start(), pickPlayer(pending(start()), other));
  const game = enter(received, pickPlayer(pending(received), outside));
  const [first, pass] = events(game);
  assert.equal(first.fieldSources.outcome, 'DERIVED');
  const removed = removeEvent(game, pass.eventId);
  assert.deepEqual(events(removed)[0], events(received)[0]);
  const edited = changeCorrectionType(pass, 'UNKNOWN');
  const corrected = correctEvent(game, pass.eventId, correctionPatch(pass, edited));
  assert.deepEqual(events(corrected)[0], events(received)[0]);
  assert.deepEqual(replay(corrected), corrected);
  const point = validatePoint(received, { winner: 'home', rallyId: received.current.set.rallyId,
    finalEvent: draftInput(pickPlayer(pending(received), outside)) });
  assert.deepEqual(events(reopenLastRally(replay(point))), point.current.set.rallies[0].events);
  assert.deepEqual(undo(point), received);
});

test('les anciennes archives sans analyse contextuelle se rejouent sans ajout de résultat', () => {
  const first = logEvent(start(), { actionType: 'RECEPTION', teamId: 'home', playerId: outside },
    { eventId: 'first', timestamp: new Date().toISOString() });
  const old = logEvent(first, { actionType: 'SET', teamId: 'home', playerId: setter },
    { eventId: 'second', timestamp: new Date().toISOString() });
  assert.equal(events(old)[0].outcome, null);
  assert.deepEqual(replay(old), old);
});

test('une correction qui établit la continuité est rejouable puis réversible', () => {
  const game = play(play(start(), 'UNKNOWN', outside), 'SET', setter);
  const event = events(game)[0];
  const corrected = correctEvent(game, event.eventId, { actionType: 'RECEPTION' });
  assert.equal(events(corrected)[0].fieldSources.outcome, 'DERIVED');
  assert.deepEqual(replay(corrected), corrected);
  const revised = correctEvent(corrected, event.eventId, { outcome: 'FAULT' });
  assert.equal(events(revised)[0].continuation, undefined);
  assert.ok(conflictMessage(...events(revised)));
  assert.deepEqual(replay(revised), revised);
  assert.deepEqual(undo(revised), corrected);
});

test('saut des presets recalculé après choix du joueur, sans priver Tab des champs préremplis', () => {
  const config = presets();
  const settings = { ...defaults, skipFilled: true };
  const ctx = context(start());
  config.individual[rosterKey(ctx.teamName, outside)] = { RECEPTION: { technique: null } };
  const draft = prepareDraft(createDraft('RECEPTION'), config, ctx);
  const choose = post => refreshSelection(draft, inputDigit(draft, 'actor', post, ctx.players, settings), settings, config, ctx);
  assert.equal(choose('2').field, 'technique');
  const otherPlayer = choose('3');
  assert.equal(otherPlayer.field, 'record');
  assert.equal(moveField(otherPlayer.draft, otherPlayer.field, settings.profile, -1).field, 'quality');
});
