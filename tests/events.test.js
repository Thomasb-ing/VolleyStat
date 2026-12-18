import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { demo } from '../data/demo.js';
import { qualityScale } from '../data/notation.js';
import { skipSuggestion, suggestNext } from '../src/core/events.js';
import { changePlayer, correctEvent, createMatch, logEvent, logOpponentAttack, observeAttack,
  removeEvent, reopenLastRally, setEndCause, startNextSet, validatePoint, LiberoReturnRequired } from '../src/core/match.js';
import { undo } from '../src/core/rally.js';
import { formationRef } from '../src/tactics/revision.js';

const start = (serving = 'home', rules = {}) => createMatch({ ...demo, serving, rules });
const play = (session, actionType, playerId, fields = {}) =>
  logEvent(session, { teamId: 'home', actionType, playerId, ...fields });
const away = (session, actionType, fields = {}) => logEvent(session, { teamId: 'away', actionType, ...fields });
const point = (session, winner) => validatePoint(session, { winner, rallyId: session.current.set.rallyId });
const events = session => session.current.set.events;
const archive = session => session.current.set.rallies.at(-1);
const advice = session => suggestNext(session.current.set);

test('un échange long conserve identités, ordre et temps sans valider le point', () => {
  let session = start('away');
  const id = session.current.set.rallyId;
  assert.deepEqual(advice(session).actions, ['RECEPTION']);
  session = away(session, 'SERVICE');
  assert.deepEqual(advice(session).actions, ['RECEPTION']);
  session = play(session, 'RECEPTION', 'home-4');
  for (let i = 0; i < 50; i++) {
    assert.equal(advice(session).actions[0], 'SET');
    session = play(session, 'SET', 'home-0');
    assert.equal(advice(session).actions[0], 'ATTACK');
    session = play(session, 'ATTACK', 'home-3', { outcome: 'IN_PLAY' });
    session = logOpponentAttack(session, 'PIPE');
    assert.deepEqual(advice(session).actions, ['DIG', 'BLOCK']);
    session = play(session, 'DIG', 'home-1');
  }
  assert.equal(events(session).length, 202);
  assert.deepEqual(session.current.set.score, { home: 0, away: 0 });
  assert.equal(session.current.set.rallies.length, 0);
  const completed = point(session, 'home');
  const rally = archive(completed);
  assert.equal(new Set(rally.events.map(e => e.eventId)).size, 202);
  rally.events.forEach((event, index) => {
    assert.equal(event.sequenceIndex, index);
    assert.equal(event.rallyId, id);
    assert.ok(event.eventId && Number.isFinite(Date.parse(event.timestamp)));
  });
  assert.deepEqual(rally.events, events(session));
  assert.equal(rally.timestamp, rally.events[0].timestamp);
  assert.ok(Date.parse(rally.endedAt) >= Date.parse(rally.timestamp));
  assert.deepEqual(events(completed), []);
});

test('ace et faute de service des deux équipes attendent une validation explicite', () => {
  for (const serving of ['home', 'away']) {
    for (const outcome of ['ACE', 'FAULT']) {
      const current = start(serving);
      const played = logEvent(current, { teamId: serving, actionType: 'SERVICE', outcome,
        playerId: serving === 'home' ? 'home-0' : null });
      assert.equal(advice(played).state, 'POINT');
      assert.deepEqual(played.current.set.score, { home: 0, away: 0 });
      const winner = outcome === 'ACE' ? serving : serving === 'home' ? 'away' : 'home';
      const closed = point(setEndCause(played, outcome === 'ACE' ? 'ACE' : 'SERVICE_FAULT'), winner);
      assert.equal(archive(closed).winner, winner);
      assert.equal(archive(closed).events.length, 1);
      assert.equal(archive(closed).serving, serving);
      assert.equal(archive(closed).events[0].rotationalPosition, serving === 'home' ? 1 : null);
      assert.equal(closed.current.set.endCause, null);
    }
  }
  assert.equal(away(start(), 'SERVICE').current.set.serving, 'home');
  assert.equal(advice(play(start(), 'SERVICE', 'home-0')).state, 'OPPONENT');
});

test('le résultat du contre peut maintenir le ballon, conclure ou signaler une faute', () => {
  const attack = logOpponentAttack(start(), 'OUTSIDE_4');
  for (const outcome of ['IN_PLAY', 'WINNER', 'FAULT', null]) {
    const blocked = play(attack, 'BLOCK', 'home-2', { outcome });
    assert.equal(advice(blocked).state, !outcome || outcome === 'IN_PLAY' ? 'BUILD' : 'POINT');
    assert.equal(events(blocked)[0].touchedBy, 'home-2');
    assert.equal(blocked.current.set.score.home, 0);
    if (outcome === 'IN_PLAY') assert.equal(events(play(blocked, 'SET', 'home-0')).length, 3);
  }
  assert.equal(events(play(attack, 'BLOCK', 'home-0')).at(-1).rotationalPosition, 1);
  assert.equal(events(away(attack, 'BLOCK', { playerId: 'away-4' })).at(-1).rotationalPosition, 5);
});

test('les quatre issues de l’attaque sont distinctes et ne déterminent aucun score', () => {
  for (const outcome of ['WINNER', 'IN_PLAY', 'BLOCKED_POINT', 'FAULT']) {
    const session = play(start(), 'ATTACK', 'home-3', { outcome, attackType: 'SETTER_DUMP' });
    assert.equal(events(session)[0].outcome, outcome);
    assert.equal(events(session).length, 1);
    assert.deepEqual(session.current.set.score, { home: 0, away: 0 });
    assert.equal(archive(point(session, 'away')).endCause, null);
  }
});

test('séquences libres, actions omises et échange vide ne fabriquent aucune observation', () => {
  const empty = point(start(), 'away');
  assert.deepEqual(archive(empty).events, []);
  assert.equal(archive(empty).tacticalVersion, null);
  const received = play(empty, 'RECEPTION', 'home-1', { outcome: 'DIRECT_RETURN' });
  assert.equal(advice(received).state, 'OPPONENT');
  const free = logOpponentAttack(received, 'FREE_BALL');
  assert.equal(events(free)[1].actionType, 'FREE_BALL');
  const dump = play(free, 'ATTACK', 'home-0', { attackType: 'SETTER_DUMP' });
  const missed = play(dump, 'UNKNOWN', null);
  const fault = away(missed, 'FAULT');
  const history = archive(point(fault, 'home')).events;
  assert.deepEqual(history.map(e => e.actionType), ['RECEPTION', 'FREE_BALL', 'ATTACK', 'UNKNOWN', 'FAULT']);
  for (const field of ['playerId', 'rotationalPosition', 'tacticalRole', 'quality', 'originZone', 'targetZone',
    'outcome', 'tacticalFormationId', 'observedPosition']) assert.equal(history.at(-1)[field], null);
});

test('photo de la rotation et des six joueurs réels par équipe avant reprise du service', () => {
  const initial = changePlayer(start('away'), 'home', { kind: 'libero', post: 6, playerId: 'home-6' });
  const position = { x: 7, y: 1.8 };
  const draft = play(initial, 'RECEPTION', 'home-6', { originZone: 5, targetZone: 3, observedPosition: position,
    tacticalFormationId: '5-1/reception/P1', tacticalVersion: '1-a', quality: 'PERFECT' });
  position.x = 2;
  const closed = point(draft, 'home');
  const rally = archive(closed);
  assert.equal(rally.tacticalVersion, '1-a');
  assert.equal(rally.events[0].tacticalRole, 'LIBERO');
  assert.equal(rally.events[0].rotationalPosition, 6);
  assert.equal(rally.events[0].observedPosition.x, 7);
  assert.equal(rally.events[0].playerId, 'home-6');
  assert.equal(rally.onCourt.home[5].player.id, 'home-6');
  assert.equal(rally.onCourt.home[5].regular.id, 'home-5');
  assert.equal(rally.onCourt.away.length, 6);
  assert.equal(rally.rotationNames.home, 'P1');
  assert.equal(rally.rotationsBefore.home.turn, 0);
  assert.equal(closed.current.set.rotations.home.turn, 1);
  assert.deepEqual(rally.scoreBefore, { home: 0, away: 0 });
  assert.deepEqual(rally.scoreAfter, { home: 1, away: 0 });
  assert.doesNotThrow(() => JSON.stringify(closed.current));
});

test('qualités par geste, zones, joueurs et coordonnées sont contrôlés', () => {
  assert.ok(qualityScale.RECEPTION.includes('PERFECT'));
  for (const invalid of [{ quality: 'NONE' }, { originZone: 0 }, { targetZone: 7 }, { outcome: 'ACE' },
    { observedPosition: { x: -1, y: 3 } }, { observedPosition: { x: 2 } }, { attackType: 'PIPE' }]) {
    assert.throws(() => play(start(), 'DIG', 'home-1', invalid));
  }
  assert.throws(() => play(start(), 'FAULT', 'home-1', { quality: 'PERFECT' }));
  assert.throws(() => play(start(), 'DIG', 'home-8'));
  assert.throws(() => play(start(), 'DIG', null));
  assert.throws(() => away(start(), 'DIG', { playerId: 'home-1' }));
  assert.throws(() => play(start(), 'BAD', 'home-1'));
});

test('correction puis suppression conservent les identifiants et réindexent la séquence', () => {
  const first = play(start('away'), 'RECEPTION', 'home-1', { quality: 'PERFECT' });
  const original = play(play(first, 'SET', 'home-0'), 'ATTACK', 'home-3', { outcome: 'WINNER' });
  const [receive, set, attack] = events(original);
  const corrected = correctEvent(original, receive.eventId, { playerId: 'home-4', quality: 'NEUTRAL' });
  assert.deepEqual(events(corrected)[0], { ...receive, playerId: 'home-4', rotationalPosition: 5,
    tacticalRole: 'OUTSIDE_2', quality: 'NEUTRAL' });
  const changed = correctEvent(corrected, attack.eventId, { actionType: 'DIG' });
  assert.equal(events(changed)[2].outcome, null);
  const removed = removeEvent(changed, set.eventId);
  assert.equal(events(removed)[1].sequenceIndex, 1);
  assert.equal(events(removed)[1].eventId, attack.eventId);
  assert.equal(events(original)[2].sequenceIndex, 2);
  assert.deepEqual(undo(undo(undo(removed))), original);
  assert.throws(() => removeEvent(removed, set.eventId));
  assert.throws(() => correctEvent(point(original, 'home'), receive.eventId, { playerId: 'home-4' }));
});

test('la correction du défenseur suit le contact lié et préserve une observation manuelle', () => {
  const session = play(logOpponentAttack(start(), 'PIPE'), 'DIG', 'home-1');
  const id = events(session)[1].eventId;
  const changed = correctEvent(session, id, { playerId: 'home-4' });
  assert.equal(events(changed)[0].touchedBy, 'home-4');
  assert.equal(events(removeEvent(changed, id))[0].touchedBy, null);
  const explicit = observeAttack(changed, { touchedBy: 'home-3', landingZone: 2 });
  assert.equal(events(removeEvent(explicit, id))[0].touchedBy, 'home-3');
  assert.equal(events(explicit)[0].landingZone, 2);
});

test('une validation répétée ne peut ni marquer deux fois ni provoquer une seconde rotation', () => {
  const draft = start('away');
  const command = { rallyId: draft.current.set.rallyId, winner: 'home' };
  const once = validatePoint(draft, command);
  assert.equal(validatePoint(once, command), once);
  assert.equal(validatePoint(once, { ...command, winner: 'away' }), once);
  assert.equal(once.current.set.rotations.home.turn, 1);
  assert.equal(once.current.set.rallies.length, 1);
  const next = play(once, 'SERVICE', 'home-1');
  assert.equal(validatePoint(next, command), next);
  assert.throws(() => validatePoint(draft, { winner: 'home' }));
  assert.throws(() => reopenLastRally(next));
});

test('confirmation du retour du libéro, réouverture et nouvelle validation sont atomiques', () => {
  const draft = changePlayer(start('away'), 'home', { kind: 'libero', post: 5, playerId: 'home-6' });
  const command = { rallyId: draft.current.set.rallyId, winner: 'home' };
  assert.throws(() => validatePoint(draft, command), LiberoReturnRequired);
  const closed = validatePoint(draft, { ...command, confirmReturn: true });
  assert.equal(validatePoint(closed, command), closed);
  assert.equal(archive(closed).onCourt.home[4].player.role, 'LIBERO');
  assert.equal(closed.current.set.rotations.home.libero, null);
  const reopened = reopenLastRally(closed);
  assert.deepEqual(reopened, draft);
  const fixed = point(reopened, 'away');
  assert.equal(archive(fixed).rallyId, command.rallyId);
  assert.deepEqual(fixed.current.set.score, { home: 0, away: 1 });
  assert.equal(fixed.current.set.rallies.length, 1);
});

test('échanges classés par set, point de match rouvert et corrigé', () => {
  const first = point(start('home', { target: 1, setsToWin: 2, margin: 1 }), 'home');
  const second = startNextSet(first, demo.lineups, 'away');
  const draft = setEndCause(away(second, 'SERVICE', { outcome: 'FAULT' }), 'SERVICE_FAULT');
  const won = point(draft, 'home');
  assert.equal(won.current.winner, 'home');
  assert.equal(won.current.completed[0].rallies.length, 1);
  assert.notEqual(archive(won).rallyId, archive(first).rallyId);
  assert.deepEqual(reopenLastRally(won), draft);
  const corrected = point(reopenLastRally(won), 'away');
  assert.equal(corrected.current.winner, null);
  assert.equal(corrected.current.set.rallies.length, 1);
  assert.equal(corrected.current.completed[0].rallies[0].winner, 'home');
});

test('chaque plan utilisé possède une révision sensible au contenu et à la variante', async () => {
  const book = JSON.parse(await readFile(new URL('../data/tactics/5-1/defense.json', import.meta.url)));
  const view = { key: 'P1', type: 'PIPE', variant: 'DOUBLE_CROSS' };
  const first = formationRef('defense', view, book);
  assert.equal(first.tacticalFormationId, '5-1/defense/P1/PIPE/DOUBLE_CROSS');
  assert.deepEqual(first, formationRef('defense', view, structuredClone(book)));
  book.rotations.P1.PIPE.variants.DOUBLE_CROSS.positions.MIDDLE_BACK.y += 0.1;
  const second = formationRef('defense', view, book);
  assert.notEqual(first.tacticalVersion, second.tacticalVersion);
  const rally = archive(point(play(away(start(), 'ATTACK', first), 'DIG', 'home-0', second), 'home'));
  assert.deepEqual(rally.events.map(e => e.tacticalVersion), [first.tacticalVersion, second.tacticalVersion]);
});

test('ignorer une passe change la suggestion sans écrire une passe fictive', () => {
  const initial = start('away');
  const received = play(initial, 'RECEPTION', 'home-4');
  const next = skipSuggestion(advice(received).actions[0]);
  assert.equal(next, 'ATTACK');
  const done = point(play(received, next, 'home-0'), 'away');
  assert.deepEqual(archive(done).events.map(event => event.actionType), ['RECEPTION', 'ATTACK']);
  assert.deepEqual(done.previous.at(-1).rallyStart, initial.current);
});

test('la cause seule est annulable et ne modifie pas la photo de début d’échange', () => {
  const initial = start();
  const cause = setEndCause(initial, 'ACE');
  assert.deepEqual(undo(cause), initial);
  const closed = point(cause, 'home');
  assert.equal(archive(closed).endCause, 'ACE');
  assert.deepEqual(archive(closed).events, []);
  assert.equal(closed.previous.at(-1).rallyStart, initial.current);
  assert.throws(() => setEndCause(initial, {}));
});
