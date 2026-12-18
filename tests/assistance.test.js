import test from 'node:test';
import assert from 'node:assert/strict';
import { demo } from '../data/demo.js';
import { createDraft, draftInput, focusField, pickPlayer, pickZone, suggestedActor, toggleOption } from '../src/core/action-draft.js';
import { autoRecord, clearField, defaults, firstField, forManualSave, hasInput, inputDigit, inputOrder,
  moveField, pointDecision, selectField } from '../src/core/assistance.js';
import { chord, commands, defaultBindings, preferences, shortcutFor, validateBindings } from '../src/core/shortcuts.js';
import { changePlayer, correctEvent, courtFor, createMatch, LiberoReturnRequired, logEvent, logOpponentAttack,
  reopenLastRally, validatePoint } from '../src/core/match.js';
import { suggestNext } from '../src/core/events.js';
import { undo } from '../src/core/rally.js';
import { matchIdentity, parseMatch, restoreSession, serializeMatch, snapshot } from '../src/storage/archive.js';
import { matchTables } from '../src/storage/csv.js';

const start = (serving = 'home') => createMatch({ ...demo, serving });
const lineup = session => courtFor(session.current, 'home').map(({ post, player }) => ({ ...player, post }));
const archive = session => snapshot(matchIdentity(), session, { defense: null, reception: null, revisions: [] });
const [setter, outside, middle] = demo.lineups.home;
const players = lineup(start()).reverse();
const initial = type => {
  const draft = createDraft(type);
  return { draft, field: firstField(draft, defaults.profile, suggestedActor(draft, players, start().current.set)) };
};
const digit = (state, n, settings = defaults) => inputDigit(state.draft, state.field, String(n), players, settings);
const enter = (state, session = start()) => {
  const actor = suggestedActor(state.draft, players, session.current.set);
  return logEvent(session, draftInput(forManualSave(state.draft, actor)));
};
const point = (session, draft, winner = 'home') => ({
  winner, rallyId: session.current.set.rallyId, finalEvent: draftInput(draft),
});

test('commandes AZERTY, QWERTY, macOS, Windows et pavé numérique', () => {
  assert.deepEqual([...'srpadcfx'].map(key => shortcutFor({ key })),
    ['SERVICE', 'RECEPTION', 'SET', 'ATTACK', 'DIG', 'BLOCK', 'FREE_BALL', 'FAULT']);
  assert.equal(shortcutFor({ code: 'KeyQ', key: 'a' }), 'ATTACK');
  for (const [i, key] of [...'à&é"\'(-è_ç'].entries()) {
    assert.equal(shortcutFor({ key, code: 'Digit' + i }), 'digit:' + i);
    assert.equal(shortcutFor({ key: String(i), code: 'Numpad' + i }), 'digit:' + i);
  }
  assert.equal(shortcutFor({ key: 'z', ctrlKey: true }), 'undo');
  assert.equal(shortcutFor({ key: 'z', metaKey: true }), 'undo');
  assert.equal(shortcutFor({ key: 'z', metaKey: true, isComposing: true }), null);
  assert.equal(shortcutFor({ key: 'z', ctrlKey: true, target: { closest: () => true } }), null);
  assert.equal(shortcutFor({ key: 'g', target: { isContentEditable: true } }), null);
  assert.equal(shortcutFor({ key: 'Tab', shiftKey: true }), 'previous');
  assert.equal(shortcutFor({ key: '*', code: 'Digit8', shiftKey: true }), 'lost');
  assert.equal(shortcutFor({ key: '+', shiftKey: true }), 'won');
  assert.equal(shortcutFor({ code: 'NumpadMultiply' }), 'lost');
  assert.equal(shortcutFor({ code: 'NumpadAdd' }), 'won');
  assert.equal(shortcutFor({ code: 'NumpadSubtract' }), 'clear');
  assert.equal(shortcutFor({ key: '-' }), 'clear');
  assert.equal(shortcutFor({ key: 'Delete' }), 'clear');
  assert.equal(chord({ key: 'Alt', altKey: true }), '');
  for (const [i, type] of ['OUTSIDE_4','OPPOSITE_2','MIDDLE_3','PIPE'].entries()) {
    assert.equal(shortcutFor({ key: '€', code: 'Digit' + '4236'[i], altKey: true }), 'away:' + type);
    assert.equal(shortcutFor({ key: 'vbnm'[i] }), 'away:' + type);
  }
});

test('chaque commande est configurable, les doublons sont rejetés et les préférences relues', () => {
  assert.equal(validateBindings(defaultBindings), defaultBindings);
  for (const { id } of commands) {
    const saved = preferences({ profile: 'EXPRESS', bindings: { [id]: ['Ctrl+K'] } });
    assert.equal(shortcutFor({ ctrlKey: true, key: 'k' }, saved.bindings), id);
    assert.deepEqual(preferences(JSON.parse(JSON.stringify(saved))), saved);
  }
  assert.throws(() => preferences({ bindings: { won: ['L'] } }));
  assert.throws(() => preferences({ bindings: { next: [] } }));
  assert.equal(preferences().profile, 'ASSISTE');
  assert.equal(preferences().autoSave, false);
});

const paths = [
  ['SERVICE', 'technique quality destination', '135'],
  ['RECEPTION', 'actor technique quality', '513'],
  ['SET', 'actor recipient technique quality', '1213'],
  ['ATTACK', 'actor technique quality destination', '2145'],
  ['DIG', 'actor technique quality', '634'],
  ['BLOCK', 'blockers outcome', '2T2'],
  ['FREE_BALL', 'actor technique destination', '215'],
  ['FAULT', 'actor technique', '35'],
];
for (const [type, order, sequence] of paths) {
  test(type + ' · chiffres, progression, validation explicite et absence de données implicites', () => {
    let state = initial(type);
    const visited = [];
    for (const key of sequence) {
      if (key === 'T') state = moveField(state.draft, state.field, 'ASSISTE', 1);
      else {
        visited.push(state.field);
        state = digit(state, key);
      }
    }
    assert.equal(visited.join(' '), order);
    assert.equal(state.field, 'record');
    const session = enter(state);
    const event = session.current.set.events[0];
    assert.equal(event.actionType, type);
    assert.equal(event.targetPosition, null);
    assert.equal(event.observedPosition, null);
    assert.equal(event.quality, state.draft.quality);
    assert.equal(event.outcome, state.draft.outcome);
    assert.deepEqual(session.current.set.score, { home: 0, away: 0 });
    if (type === 'SERVICE') assert.equal(event.playerId, setter);
    if (type === 'SET') assert.equal(event.recipientId, outside);
  });
}

test('mêmes événements par les boutons et le terrain, le clavier seul ou les deux', () => {
  const session = start();
  const keyboard = [...'1213'].reduce((s, key) => digit(s, key), initial('SET'));
  const click = pickPlayer(pickPlayer(createDraft('SET'), setter), outside);
  const pointer = toggleOption(toggleOption(click, 'technique', 'TEN_FINGERS'), 'quality', 'POSITIVE');
  const mixed = digit({ draft: toggleOption(click, 'technique', 'TEN_FINGERS'), field: 'quality' }, '3');
  const compare = draft => {
    const { timestamp, eventId, ...observations } = logEvent(session, draftInput(draft)).current.set.events[0];
    return observations;
  };
  assert.deepEqual(compare(pointer), compare(keyboard.draft));
  assert.deepEqual(compare(mixed.draft), compare(pointer));
  const keyed = [...'2145'].reduce((s, key) => digit(s, key), initial('ATTACK'));
  const target = pickZone(pickPlayer(createDraft('ATTACK'), outside), 'away', 5);
  assert.deepEqual(compare(keyed.draft), compare(toggleOption(toggleOption(target, 'technique', 'HIT'), 'quality', 'PERFECT')));
});

test('Tab laisse les champs inconnus, retour et effacement ne touchent que le champ choisi', () => {
  let state = digit(initial('ATTACK'), 2);
  state = moveField(state.draft, state.field, 'ASSISTE', 1);
  assert.equal(state.draft.technique, null);
  state = digit(state, 0);
  assert.equal(state.draft.quality, 'FAULT');
  assert.equal(state.draft.outcome, null);
  const previous = moveField(state.draft, state.field, 'ASSISTE', -1);
  assert.equal(previous.field, 'quality');
  const cleared = clearField(previous.draft, previous.field);
  assert.equal(cleared.actorId, outside);
  assert.equal(cleared.quality, null);
  assert.equal(moveField(cleared, 'actor', 'ASSISTE', -1), null);
  assert.equal(moveField(cleared, 'record', 'ASSISTE', 1), null);
  assert.throws(() => digit(previous, 5));
  const held = digit(previous, 3, { ...defaults, advance: false });
  assert.equal(held.field, 'quality');
  assert.equal(held.draft.quality, 'POSITIVE');
  const origin = digit(selectField(cleared, 'origin'), 2);
  assert.deepEqual(origin.draft.origin, { side: 'home', zone: 2 });
  assert.equal(draftInput(origin.draft).originPosition, null);
  assert.equal(clearField(origin.draft, 'origin').origin, null);
});

test('postes après rotation et libéro, sans dépendance au placement graphique', () => {
  const session = changePlayer(start('away'), 'home', { kind: 'libero', post: 6, playerId: 'home-6' });
  assert.equal(inputDigit(createDraft('RECEPTION'), 'actor', '6', lineup(session), defaults).draft.actorId, 'home-6');
  const rotated = validatePoint(session, { winner: 'home', rallyId: session.current.set.rallyId });
  const field = lineup(rotated).reverse();
  assert.equal(inputDigit(createDraft('DIG'), 'actor', '5', field, defaults).draft.actorId, 'home-6');
  assert.equal(inputDigit(createDraft('DIG'), 'actor', '1', field, defaults).draft.actorId, outside);
});

test('contre multiple, ajout, retrait et résultat indépendant du contact et de la complétude', () => {
  let state = digit(digit(initial('BLOCK'), 2), 3);
  assert.deepEqual(state.draft.blockerIds, [outside, middle]);
  state = digit(state, 2);
  assert.deepEqual(state.draft.blockerIds, [middle]);
  state = digit(moveField(state.draft, state.field, 'ASSISTE', 1), 5);
  const block = enter(state).current.set.events[0];
  assert.equal(block.outcome, 'NO_CONTACT');
  assert.equal(block.blockTouchId, null);
  assert.equal(block.blockerCount, null);
});

test('les trois profils conservent le même brouillon et Express exige une observation explicite', () => {
  const draft = digit(initial('ATTACK'), 2).draft;
  const kept = structuredClone(draft);
  assert.deepEqual(inputOrder(draft, 'EXPRESS'), ['actor', 'record']);
  assert.ok(inputOrder(draft, 'DETAILLE').includes('outcome'));
  assert.ok(!inputOrder(draft, 'ASSISTE').includes('outcome'));
  assert.deepEqual(draft, kept);
  const empty = createDraft('ATTACK');
  const express = { ...defaults, profile: 'EXPRESS' };
  assert.equal(autoRecord(empty, draft, express), false);
  assert.equal(autoRecord(empty, draft, { ...defaults, autoSave: true }), false);
  express.autoSave = true;
  assert.equal(autoRecord(empty, draft, express), true);
  assert.equal(autoRecord(empty, empty, express), false);
  assert.equal(autoRecord(createDraft('BLOCK'), digit(initial('BLOCK'), 3).draft, express), false);
});

test('suggestions erronées modifiables, geste manquant et politique de fin du point', () => {
  const session = start('away');
  const next = type => suggestedActor(createDraft(type), players, session.current.set);
  assert.equal(next('SERVICE'), null);
  assert.equal(next('SET').id, setter);
  const empty = initial('SERVICE').draft;
  for (const policy of ['ASK', 'INCLUDE']) {
    assert.equal(pointDecision(empty, policy), 'POINT');
    assert.equal(pointDecision(createDraft('SET'), policy), 'POINT');
    assert.equal(pointDecision(toggleOption(empty, 'quality', 'NEGATIVE'), policy), 'INCOMPLETE');
  }
  assert.equal(forManualSave(empty, players[0]), empty);
  assert.equal(hasInput(focusField(createDraft('ATTACK'), 'origin')), false);
  const pass = digit(digit(initial('SET'), 4), 2);
  assert.equal(pointDecision(pass.draft, defaults.pointPolicy), 'ASK');
  assert.equal(pointDecision(pass.draft, 'INCLUDE'), 'INCLUDE');
  const passed = enter(pass, session);
  assert.equal(passed.current.set.events[0].playerId, players.find(p => p.post === 4).id);
  assert.equal(suggestedActor(createDraft('ATTACK'), players, passed.current.set).id, outside);
  const hit = digit(initial('ATTACK'), 3);
  assert.equal(hit.draft.actorId, middle);
  const wrong = enter(hit, passed);
  const corrected = correctEvent(wrong, wrong.current.set.events.at(-1).eventId, { outcome: 'IN_PLAY' });
  assert.equal(suggestNext(corrected.current.set).state, 'OPPONENT_ATTACK');
  assert.equal(corrected.current.set.events.length, 2);
  assert.equal(corrected.current.set.events[0].quality, null);
  const defended = logOpponentAttack(corrected, 'MIDDLE_3');
  assert.deepEqual(suggestNext(defended.current.set).actions, ['DIG', 'BLOCK']);
  assert.equal(suggestNext(enter(digit(initial('DIG'), 2), defended).current.set).actions[0], 'SET');
});

test('geste et point forment une transition, un seul score et une seule rotation, même après réimport', () => {
  const session = start('away');
  const draft = digit(initial('ATTACK'), 4).draft;
  const command = point(session, draft);
  const closed = validatePoint(session, command);
  assert.equal(closed.previous.length, 1);
  assert.equal(closed.current.set.score.home, 1);
  assert.equal(closed.current.set.rotations.home.turn, 1);
  assert.equal(closed.current.set.rallies[0].events.length, 1);
  assert.equal(validatePoint(closed, command), closed);
  assert.deepEqual(undo(closed), session);
  const saved = parseMatch(serializeMatch(archive(closed)));
  const restored = restoreSession(saved);
  assert.deepEqual(restored, closed);
  assert.deepEqual(undo(restored), session);
  assert.equal(matchTables(saved).events.length, 1);
  const reopened = reopenLastRally(restored);
  assert.deepEqual(reopened.current.set.events, closed.current.set.rallies[0].events);
  const corrected = correctEvent(reopened, reopened.current.set.events[0].eventId, { quality: 'NEUTRAL' });
  const result = validatePoint(corrected, { rallyId: command.rallyId, winner: 'away' });
  assert.deepEqual(result.current.set.score, { home: 0, away: 1 });
  assert.equal(matchTables(archive(result)).events.length, 1);
});

test('échec de validation et confirmation du libéro ne publient aucun état intermédiaire', () => {
  const session = changePlayer(start('away'), 'home', { kind: 'libero', post: 5, playerId: 'home-6' });
  const original = structuredClone(session);
  const command = point(session, pickPlayer(createDraft('DIG'), 'home-6'));
  assert.throws(() => validatePoint(session, { ...command, finalEvent: { ...command.finalEvent, playerId: 'inconnu' } }));
  assert.throws(() => validatePoint(session, command), LiberoReturnRequired);
  assert.deepEqual(session, original);
  const confirmed = validatePoint(session, { ...command, confirmReturn: true });
  assert.equal(confirmed.current.set.rotations.home.libero, null);
  assert.equal(confirmed.current.set.rallies.at(-1).events[0].playerId, 'home-6');
  assert.deepEqual(undo(restoreSession(archive(confirmed))), original);
});

test('un long échange conserve le contact lié au dernier geste et empêche le double comptage', () => {
  let session = start();
  for (let i = 0; i < 30; i++) {
    session = logOpponentAttack(session, 'PIPE');
    session = enter(digit(initial('DIG'), 1), session);
    session = enter(digit(digit(initial('SET'), 3), 4), session);
    session = enter(digit(initial('ATTACK'), 4), session);
  }
  session = logOpponentAttack(session, 'OPPOSITE_2');
  const result = validatePoint(session, point(session, digit(initial('DIG'), 5).draft, 'away'));
  const restored = restoreSession(archive(result));
  const events = restored.current.set.rallies[0].events;
  assert.equal(events.length, 122);
  assert.equal(events.at(-2).contactEventId, events.at(-1).eventId);
  assert.equal(undo(restored).current.set.events.at(-1).touchedBy, null);
  assert.deepEqual(reopenLastRally(restored).current.set.events, events);
  const failed = logEvent(start(), { teamId: 'home', actionType: 'SERVICE', playerId: setter, outcome: 'FAULT' });
  assert.throws(() => validatePoint(failed, point(failed, digit(initial('FAULT'), 1).draft, 'away')));
  assert.equal(failed.current.set.score.away, 0);
});
