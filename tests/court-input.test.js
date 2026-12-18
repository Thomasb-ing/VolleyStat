import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { demo } from '../data/demo.js';
import { awardPoint, changePlayer, correctEvent, courtFor, createMatch, logEvent } from '../src/core/match.js';
import { createDraft, draftInput, focusField, pickLocation, pickPlayer, pickPosition, pickZone,
  confirmBlockers, readyToRecord, restoreDraft, suggestedActor, toggleOption } from '../src/core/action-draft.js';
import { zoneAt } from '../src/core/spatial.js';
import { formation } from '../src/tactics/serve-receive.js';
import { defenseFormation, mainAttacks } from '../src/tactics/defense.js';
import { initCourtInput } from '../src/ui/court-input.js';
import { layoutTargets, screenToCourt, toSvg } from '../src/ui/coordinates.js';
import { matchIdentity, parseMatch, restoreSession, serializeMatch, snapshot } from '../src/storage/archive.js';
import { matchTables } from '../src/storage/csv.js';

const plans = name => JSON.parse(readFileSync(new URL('../data/tactics/5-1/' + name + '.json', import.meta.url), 'utf8'));
const reception = plans('serve-receive');
const defense = plans('defense');
const [setter, outside, middle] = demo.lineups.home;
const archive = (session, draft = createDraft()) => snapshot(matchIdentity(), session,
  { reception: null, defense: null, revisions: [] }, { draft });
const event = session => session.current.set.events.at(-1);
const record = (draft, session = createMatch(demo)) => logEvent(session, draftInput(draft));

test('chaque joueur peut être observé dans les six rotations et les six vues tactiques sans déplacement', () => {
  let session = createMatch(demo);
  for (let turn = 0; turn < 6; turn++) {
    const court = courtFor(session.current, 'home');
    const before = structuredClone(court);
    const views = [formation(court, 'reception', reception), formation(court, 'attack', reception),
      ...mainAttacks.map(type => defenseFormation(court, type, defense))];
    for (const { players } of views) {
      const positions = structuredClone(players);
      assert.equal(suggestedActor(createDraft('SERVICE'), players, session.current.set).id, court[0].player.id);
      for (const { id, post } of players) {
        const draft = pickPlayer(createDraft('DIG'), id);
        const saved = event(record(draft, session));
        assert.equal(saved.playerId, id);
        assert.equal(saved.rotationalPosition, post);
        assert.equal(saved.observedPosition, null);
      }
      assert.deepEqual(players, positions);
    }
    assert.deepEqual(court, before);
    session = awardPoint(awardPoint(session, 'away'), 'home');
  }
});

test('le libéro réel est sélectionnable, même pour un geste irrégulier et sans faute implicite', () => {
  const session = changePlayer(createMatch(demo), 'home', { kind: 'libero', post: 6, playerId: 'home-6' });
  const libero = formation(courtFor(session.current, 'home'), 'reception', reception).players.find(p => p.role === 'LIBERO');
  assert.equal(event(record(pickPlayer(createDraft('RECEPTION'), libero.id), session)).rotationalPosition, 6);
  const block = confirmBlockers(pickPlayer(pickPlayer(createDraft('BLOCK'), libero.id), setter));
  const result = record(block, session);
  assert.deepEqual(event(result).blockerIds, [libero.id, setter]);
  assert.equal(event(result).outcome, null);
  assert.equal(event(result).blockTouchId, null);
  assert.deepEqual(result.current.set.rotations, session.current.set.rotations);
});

test('les suggestions restent à confirmer et la passe bascule vers le destinataire', () => {
  const session = createMatch(demo);
  const players = formation(courtFor(session.current, 'home'), 'attack', reception).players;
  const empty = createDraft('SET');
  assert.equal(empty.interactionMode, 'SELECT_ACTOR');
  assert.equal(suggestedActor(empty, players, session.current.set).id, setter);
  assert.equal(readyToRecord(empty), false);
  assert.equal(suggestedActor(createDraft('ATTACK'), players, session.current.set), null);
  const pass = pickPlayer(empty, setter);
  assert.equal(pass.interactionMode, 'SELECT_RECIPIENT');
  const target = pickPlayer(pass, outside);
  const corrected = pickPlayer(focusField(target, 'actor'), middle);
  assert.equal(corrected.actorId, middle);
  assert.equal(corrected.recipientId, outside);
  const attack = createDraft('ATTACK');
  const next = record(corrected, session);
  assert.equal(suggestedActor(attack, players, next.current.set).id, outside);
  assert.equal(attack.actorId, null);
  assert.equal(suggestedActor(attack, players, record(pickPlayer(createDraft('DIG'), middle), next).current.set), null);
  assert.equal(createDraft().interactionMode, 'VIEW_ONLY');
  assert.throws(() => pickPlayer(createDraft(), setter));
});

test('les douze zones conventionnelles respectent les deux orientations, les limites et les sorties', () => {
  for (const [side, y, expected] of [['home', 1, [4, 3, 2]], ['home', 6, [5, 6, 1]],
    ['away', 6, [1, 6, 5]], ['away', 1, [2, 3, 4]]]) {
    assert.deepEqual([1, 4, 8].map(x => zoneAt(side, { x, y })), expected);
  }
  assert.equal(zoneAt('home', { x: 9, y: 9 }), 1);
  assert.equal(zoneAt('away', { x: 0, y: 0 }), 2);
  assert.equal(zoneAt('home', { x: 3, y: 3 }), 6);
  assert.equal(zoneAt('away', { x: 9.001, y: 6 }), null);
});

test('la projection écran relit la matrice après zoom, décalage, rotation et redimensionnement', () => {
  let inverse;
  const svg = { getScreenCTM: () => ({ inverse: () => inverse }) };
  for (const [a,b,c,d,e,f] of [[.25,0,0,.25,320,40],[0,.8,-.8,0,1700,25],[1.3,0,0,1.3,0,0]]) {
    const det = a*d - b*c;
    inverse = { a: d/det, b: -b/det, c: -c/det, d: a/det, e: (c*f-d*e)/det, f: (b*e-a*f)/det };
    for (const side of ['home','away']) {
      const position = { x: 3.14, y: 5.86 };
      const { x, y } = toSvg(position, side);
      assert.deepEqual(screenToCourt(svg, { clientX: a*x+c*y+e, clientY: b*x+d*y+f }), { side, ...position });
    }
  }
});

test('les six cibles superposées restent distinctes avec au moins 44 px, indépendamment du plan', () => {
  for (const scale of [.18, .24, .45]) {
    const points = Array.from({ length: 6 }, () => Object.freeze({ x: 450, y: 1150 }));
    const layout = layoutTargets(points, scale);
    for (const [i, p] of layout.entries()) {
      assert.ok(220 * p.size * scale >= 44);
      for (const q of layout.slice(i + 1)) assert.ok(Math.max(Math.abs(p.x-q.x), Math.abs(p.y-q.y)) * scale >= 44);
    }
    assert.deepEqual(points[0], { x: 450, y: 1150 });
  }
});

test('une destination derrière un joueur conserve l’auteur et reste indépendante de la position réelle', () => {
  const receive = pickPlayer(createDraft('RECEPTION'), outside);
  const point = { x: 4.5, y: 1.22 };
  const draft = focusField(receive, 'destination');
  assert.throws(() => pickPlayer(draft, middle));
  const target = pickPosition(draft, 'home', point);
  const observed = pickPosition(focusField(target, 'observedPosition'), 'home', { x: 0, y: 7.3 });
  const result = record(observed);
  const row = matchTables(archive(result)).events[0];
  assert.equal(row.playerId, outside);
  assert.equal(row.recipientId, null);
  assert.equal(row.targetX, point.x);
  assert.equal(row.targetZone, 3);
  assert.equal(row.observedX, 0);
  assert.equal(row.observedSide, 'home');
  assert.equal(row.observedZone, 5);
  assert.deepEqual(event(result).targetPosition, point);
  assert.throws(() => pickPosition(focusField(target, 'observedPosition'), 'away', point));
});

test('départ, destination, chute et contact restent distincts au rechargement et à la correction', () => {
  const draft = createDraft('ATTACK', 'away', 'PIPE');
  const start = pickPosition(focusField(draft, 'origin'), 'away', { x: 4.35, y: 4.12 });
  const target = pickPosition(focusField(start, 'destination'), 'home', { x: 2, y: 7 });
  const landed = pickPosition(focusField(target, 'landing'), 'home', { x: 7, y: 2 });
  const saved = record(landed);
  const file = parseMatch(serializeMatch(archive(saved, landed)));
  assert.deepEqual(file.view.draft, landed);
  const restored = restoreSession(file);
  const [row] = matchTables(file).events;
  assert.deepEqual([row.originZone, row.targetZone, row.landingZone], [6, 5, 2]);
  assert.deepEqual([row.originX, row.targetY, row.landingX], [4.35, 7, 7]);
  assert.equal(row.touchedBy, null);
  const changed = correctEvent(restored, row.eventId, { targetZone: 6 });
  assert.equal(event(changed).targetPosition, null);
  assert.deepEqual(event(changed).originPosition, event(restored).originPosition);
  assert.deepEqual(event(changed).landingPosition, event(restored).landingPosition);
  assert.deepEqual(restoreSession(archive(changed)).current, changed.current);
  assert.throws(() => logEvent(createMatch(demo), { ...draftInput(landed), targetZone: 3 }));
});

test('sorties latérales, longues, sans coordonnées et gestes sans destination connue', () => {
  const attack = pickPlayer(createDraft('ATTACK'), outside);
  const fault = toggleOption(attack, 'outcome', 'FAULT');
  const blocked = toggleOption(attack, 'outcome', 'BLOCKED_POINT');
  for (const draft of [fault, blocked]) {
    const saved = event(record(draft));
    assert.equal(saved.targetZone, null);
    assert.equal(saved.targetOut, null);
    assert.equal(saved.targetPosition, null);
  }
  for (const point of [{ x: -.4, y: 6 }, { x: 9.2, y: 7 }, { x: 5, y: 9.4 }, null]) {
    const draft = point ? pickPosition(attack, 'away', point) :
      pickLocation(attack, { side: 'away', zone: null, out: true });
    const file = parseMatch(serializeMatch(archive(record(draft), draft)));
    const saved = file.match.set.events[0];
    assert.equal(saved.targetSide, 'away');
    assert.equal(saved.targetOut, true);
    assert.equal(saved.targetZone, null);
    assert.equal(saved.outcome, null);
    assert.deepEqual(saved.targetPosition, point);
    assert.equal(matchTables(file).events[0].targetOut, true);
    assert.equal(pickLocation(draft, null).destination, null);
  }
});

test('anciens modes et sélection au clavier sans coordonnées fictives', () => {
  const legacy = { ...pickPlayer(createDraft('SERVICE'), setter), interactionMode: 'auto' };
  const current = restoreDraft(legacy);
  assert.equal(current.interactionMode, 'SELECT_DESTINATION');
  const saved = event(record(pickZone(current, 'away', 5)));
  assert.equal(saved.targetPosition, null);
  assert.equal(saved.targetZone, 5);
  assert.equal(restoreDraft({ ...createDraft(), interactionMode: 'player' }).interactionMode, 'VIEW_ONLY');
});

// Exercise the actual delegated handlers without a layout engine. The SVG stub is
// hidden (width zero) so it receives input without constructing graphical elements.
for (const pointerType of ['mouse', 'pen', 'touch']) {
  test(pointerType + ' · priorité spatiale, annulation et activation unique au relâchement', () => {
    const listeners = {};
    const svg = {
      dataset: {}, classList: { toggle() {} }, querySelectorAll: () => [],
      getBoundingClientRect: () => ({ width: 0 }),
      getScreenCTM: () => ({ inverse: () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }) }),
      addEventListener(name, callback) { listeners[name] = callback; },
    };
    const marker = { classList: { toggle() {} }, setAttribute() {}, closest: () => marker };
    const emit = (name, overrides = {}) => listeners[name]({ target: marker, pointerId: 31,
      clientX: 225, clientY: 510, button: 0, pointerType, ...overrides });
    const selections = [];
    const court = initCourtInput(svg, { update: next => selections.push(next),
      out: {}, erase: {}, notify: assert.fail, announce: assert.fail });
    const show = draft => court.render(draft, [{ id: middle }], [marker], null, false);
    show(createDraft());
    emit('pointerdown');
    emit('pointerup');
    show(createDraft('BLOCK'));
    emit('pointerdown');
    emit('pointercancel');
    emit('pointerup');
    emit('pointerdown');
    emit('pointermove', { clientX: 123 });
    emit('pointerup');
    assert.equal(selections.length, 0);
    emit('pointerdown');
    emit('pointerup');
    emit('click', { detail: 1 });
    assert.equal(selections.length, 1);
    assert.deepEqual(selections[0].blockerIds, [middle]);
    show(focusField(pickPlayer(createDraft('RECEPTION'), outside), 'destination'));
    emit('pointerdown');
    emit('pointerup');
    assert.equal(selections[1].actorId, outside);
    assert.deepEqual(selections[1].destination, { side: 'home', zone: 3, x: 4.5, y: 1.2 });
  });
}
