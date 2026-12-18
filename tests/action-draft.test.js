import test from 'node:test';
import assert from 'node:assert/strict';
import { demo } from '../data/demo.js';
import { createDraft, draftInput, focusField, pickPlayer, pickZone, readyToRecord,
  toggleCollective, toggleOption } from '../src/core/action-draft.js';
import { createMatch, correctEvent, logEvent } from '../src/core/match.js';
import { suggestNext } from '../src/core/events.js';
import { matchIdentity, parseMatch, restoreSession, serializeMatch, snapshot } from '../src/storage/archive.js';
import { matchTables } from '../src/storage/csv.js';

const [setter, outside, middle, opposite, other] = demo.lineups.home;
const archive = (session, draft) => snapshot(matchIdentity(), session,
  { reception: null, defense: null, revisions: [] }, { phase: 'rotation', draft });
const firstEvent = session => session.current.set.events[0];

test('le type seul prépare le geste et la sélection du joueur ne crée aucune observation supplémentaire', () => {
  for (const type of ['SERVICE', 'RECEPTION', 'SET', 'ATTACK', 'DIG', 'BLOCK', 'FREE_BALL', 'FAULT']) {
    const initial = Object.freeze(createDraft(type));
    assert.equal(readyToRecord(initial), false);
    assert.throws(() => draftInput(initial));
    const playerId = type === 'BLOCK' ? middle : setter;
    const draft = pickPlayer(initial, playerId);
    assert.equal(initial.actorId, null);
    const event = firstEvent(logEvent(createMatch(demo), draftInput(draft)));
    assert.equal(event.playerId, type === 'BLOCK' ? null : playerId);
    assert.deepEqual(event.blockerIds, type === 'BLOCK' ? [playerId] : null);
    assert.equal(event.actionType, type);
    for (const key of ['technique', 'quality', 'outcome', 'attackType', 'recipientId', 'blockerCount', 'blockTouchId',
      'teamFault', 'originZone', 'targetZone', 'observedPosition']) assert.equal(event[key], null, key);
    assert.ok(!('activeField' in event || 'interactionMode' in event));
  }
});

test('la passe sépare auteur, destinataire et coordonnées, y compris après correction de l’auteur', () => {
  const author = pickPlayer(createDraft('SET'), setter);
  assert.equal(author.activeField, 'recipient');
  assert.throws(() => pickPlayer(author, setter));
  const recipient = pickPlayer(author, other);
  const position = pickZone(focusField(recipient, 'origin'), 'home', 2);
  assert.equal(position.interactionMode, 'SELECT_RECIPIENT');
  const draft = pickZone(focusField(position, 'destination'), 'home', 4);
  const event = firstEvent(logEvent(createMatch(demo), draftInput(draft)));
  assert.equal(event.playerId, setter);
  assert.equal(event.recipientId, other);
  assert.equal(event.originZone, 2);
  assert.equal(event.targetZone, 4);
  assert.equal(event.targetSide, 'home');
  assert.equal(pickPlayer(focusField(draft, 'actor'), other).recipientId, null);
  assert.equal(pickZone(focusField(draft, 'destination'), 'home', 4).destination, null);
  assert.throws(() => pickZone(position, 'away', 3));
  assert.throws(() => pickZone(draft, 'home', 7));
  assert.throws(() => logEvent(createMatch(demo), { ...draftInput(draft), recipientId: 'home-8' }));
});

test('chaque option est réversible et validée selon le geste, sans attribution de point', () => {
  let draft = pickPlayer(createDraft('ATTACK'), outside);
  for (const [field, value] of Object.entries({ technique: 'HIT', quality: 'POSITIVE', outcome: 'WINNER', attackType: 'PIPE' })) {
    draft = toggleOption(draft, field, value);
    assert.equal(toggleOption(draft, field, value)[field], null);
  }
  assert.throws(() => toggleOption(draft, 'technique', 'FLOAT'));
  assert.equal(toggleOption(draft, 'quality', 'PERFECT').quality, 'PERFECT');
  const session = logEvent(createMatch(demo), draftInput(draft));
  assert.equal(firstEvent(session).outcome, 'WINNER');
  assert.deepEqual(session.current.set.score, { home: 0, away: 0 });
  assert.equal(suggestNext(session.current.set).actions.length, 0);
  assert.throws(() => logEvent(session, { ...draftInput(draft), technique: 'FLOAT' }));
});

test('un brouillon annulé ou remplacé ne touche ni au journal, ni aux données exportées', () => {
  const session = logEvent(createMatch(demo), draftInput(pickPlayer(createDraft('RECEPTION'), other)));
  const before = structuredClone(session);
  const partial = pickPlayer(createDraft('SET'), setter);
  const saved = archive(session, partial);
  const cancelled = { ...saved, view: { ...saved.view, draft: createDraft() } };
  assert.deepEqual(matchTables(saved), matchTables(cancelled));
  assert.equal(matchTables(saved).events.length, 1);
  assert.equal(cancelled.view.draft.actorId, null);
  assert.equal(readyToRecord(cancelled.view.draft), false);
  assert.deepEqual(session, before);
});

test('faute collective et changement vers une faute individuelle sans attribution implicite', () => {
  const draft = toggleCollective(pickPlayer(createDraft('FAULT'), outside));
  const event = firstEvent(logEvent(createMatch(demo), draftInput(draft)));
  assert.equal(event.playerId, null);
  assert.equal(event.teamFault, true);
  assert.equal(event.quality, null);
  assert.equal(pickPlayer(draft, other).teamFault, null);
  assert.throws(() => toggleCollective(createDraft('SET')));
});

test('contre collectif, deux ou trois avants distincts sans déduire le contact', () => {
  const initial = logEvent(createMatch(demo), draftInput(createDraft('ATTACK', 'away', 'OUTSIDE_4')));
  const single = pickPlayer(createDraft('BLOCK'), middle);
  assert.equal(readyToRecord(single), true);
  const pair = pickPlayer(single, opposite);
  const triple = pickPlayer(pair, outside);
  assert.deepEqual(pickPlayer(triple, outside), pair);
  const unusual = logEvent(initial, draftInput(pickPlayer(single, setter)));
  assert.deepEqual(unusual.current.set.events[1].blockerIds, [middle, setter]);
  assert.equal(unusual.current.set.events[1].outcome, null);
  assert.throws(() => logEvent(initial, { ...draftInput(pair), blockerIds: [middle, middle] }));
  const session = logEvent(initial, draftInput(triple));
  assert.equal(firstEvent(session).touchedBy, null);
  assert.equal(session.current.set.events[1].playerId, null);
  assert.equal(matchTables(archive(session, createDraft())).events[1].blockerIds, [middle, opposite, outside].join('|'));
});

test('chute, zone visée et contact adverse restent des observations indépendantes', () => {
  const initial = createDraft('ATTACK', 'away', 'OUTSIDE_4');
  const target = pickZone(initial, 'home', 2);
  const landing = pickZone(focusField(target, 'landing'), 'home', 6);
  assert.equal(draftInput(landing).touchedBy, null);
  assert.throws(() => pickZone(landing, 'away', 3));
  const event = draftInput(pickPlayer(focusField(landing, 'touch'), other));
  assert.equal(event.touchedBy, other);
  assert.equal(event.playerId, null);
  assert.equal(event.landingZone, 6);
  assert.equal(event.targetZone, 2);
});

test('reprise JSON du brouillon partiel, correction de geste et export des seuls événements validés', () => {
  const pass = toggleOption(pickPlayer(pickPlayer(createDraft('SET'), setter), outside), 'technique', 'TEN_FINGERS');
  const session = logEvent(createMatch(demo), draftInput(pass));
  const partial = pickPlayer(createDraft('BLOCK'), outside);
  const saved = parseMatch(serializeMatch(archive(session, partial)));
  assert.deepEqual(saved.view.draft, partial);
  assert.deepEqual(restoreSession(saved).current, session.current);
  const [row] = matchTables(saved).events;
  assert.equal(row.recipientId, outside);
  assert.equal(row.technique, 'TEN_FINGERS');
  const changed = correctEvent(session, row.eventId, { actionType: 'DIG' });
  assert.equal(firstEvent(changed).recipientId ?? null, null);
  assert.equal(firstEvent(changed).technique ?? null, null);
  assert.deepEqual(restoreSession(archive(changed, createDraft())).current, changed.current);
  for (const invalid of [{ blockerIds: 'x' }, { actionType: 'INVALID' }, { destination: { side: 'home', zone: -1 } },
    { actorId: 'away-4' }, { quality: 'INVALID' }]) {
    assert.throws(() => restoreSession(archive(session, { ...partial, ...invalid })));
  }
});

test('la destination reste active pour préciser ou corriger la cible', () => {
  const draft = pickPlayer(createDraft('ATTACK'), other);
  assert.equal(draft.interactionMode, 'SELECT_DESTINATION');
  const selecting = focusField(draft, 'destination');
  assert.equal(selecting.interactionMode, 'SELECT_DESTINATION');
  const chosen = pickZone(selecting, 'away', 3);
  assert.equal(chosen.interactionMode, 'SELECT_DESTINATION');
  assert.equal(chosen.actorId, other);
  assert.deepEqual(chosen.destination, { side: 'away', zone: 3 });
});

test('désigner la zone avant le destinataire conserve le passeur', () => {
  const draft = pickPlayer(createDraft('SET'), setter);
  const target = pickZone(focusField(draft, 'destination'), 'home', 4);
  const recipient = pickPlayer(target, outside);
  assert.equal(recipient.actorId, setter);
  assert.equal(recipient.recipientId, outside);
  assert.deepEqual(recipient.destination, target.destination);
  assert.equal(pickPlayer(focusField(recipient, 'actor'), other).actorId, other);
});
