import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { actions, demo } from '../data/demo.js';
import { ActionDefinitions, fieldsFor, qualityCodes, qualityNumber } from '../data/action-definitions.js';
import { createDraft, confirmBlockers, draftInput, focusField, observePosition, optionShortcut, pickPlayer, pickZone,
  restoreDraft, toggleCollective, toggleOption } from '../src/core/action-draft.js';
import { awardPoint, correctEvent, createMatch, logEvent } from '../src/core/match.js';
import { actionCodes, suggestNext } from '../src/core/events.js';
import { observationStats, summarizeActions } from '../src/stats/observations.js';
import { matchIdentity, parseMatch, restoreSession, serializeMatch, snapshot } from '../src/storage/archive.js';
import { matchTables } from '../src/storage/csv.js';

const [setter, outside, middle, opposite] = demo.lineups.home;
const fresh = () => createMatch(demo);
const prepare = type => pickPlayer(createDraft(type), type === 'BLOCK' ? middle : setter);
const save = (draft, session = fresh()) => logEvent(session, draftInput(draft));
const last = session => session.current.set.events.at(-1);
const archive = (session, draft = createDraft()) => snapshot(matchIdentity(), session,
  { defense: null, reception: null, revisions: [] }, { draft });
const options = (draft, values) => Object.entries(values).reduce((d, [key, value]) => toggleOption(d, key, value), draft);

const expected = {
  SERVICE: ['FLOAT', 'TOPSPIN', 'FLAT', 'OTHER'],
  RECEPTION: ['FOREARM', 'TEN_FINGERS', 'OTHER'],
  SET: ['TEN_FINGERS', 'FOREARM', 'ONE_HAND', 'OTHER'],
  ATTACK: ['HIT', 'ROLL_SHOT', 'TIP', 'OTHER'],
  DIG: ['FOREARM', 'TEN_FINGERS', 'ONE_HAND', 'OTHER'],
  BLOCK: ['ACTIVE', 'SOFT'],
  FREE_BALL: ['FOREARM', 'TEN_FINGERS', 'ONE_HAND', 'OTHER'],
  FAULT: ['NET', 'ROTATION', 'ILLEGAL_CONTACT', 'CROSSING', 'OTHER'],
};
for (const [type, techniques] of Object.entries(expected)) {
  test(type + ' · catalogue, navigation et validation de chaque choix facultatif', () => {
    const def = ActionDefinitions[type];
    assert.equal(def.id, type);
    assert.deepEqual(Object.keys(def.techniques), techniques);
    assert.equal(def.keyboardOrder.at(-1), 'record');
    assert.equal(def.courtModes.origin, 'SELECT_ORIGIN');
    assert.ok(def.validation.actor);
    assert.deepEqual(Object.keys(def.qualities), type === 'FAULT' ? ['FAULT'] : qualityCodes);
    for (const [field, values] of Object.entries(def.options)) {
      for (const value of Object.keys(values)) {
        const draft = toggleOption(prepare(type), field, value);
        const event = last(save(draft));
        assert.equal(event[field], value);
        assert.equal(toggleOption(draft, field, value)[field], null);
        if (field !== 'quality') assert.equal(event.quality, null);
        if (field !== 'outcome') assert.equal(event.outcome, null);
      }
    }
  });
}

test('raccourcis uniques et libellés spécifiques sans remplacement des données absentes', () => {
  assert.deepEqual(actions.map(action => action.shortcut), [...'SRPADCFX']);
  for (const a of actions) assert.equal(a.label, ActionDefinitions[actionCodes[a.id]].label);
  assert.deepEqual(qualityCodes.map(qualityNumber), [0,1,2,3,4]);
  assert.equal(qualityNumber(null), null);
  assert.equal(ActionDefinitions.RECEPTION.qualities.NEUTRAL, 'Exploitable');
  assert.equal(ActionDefinitions.ATTACK.qualities.PERFECT, 'Point gagnant');
  assert.equal(ActionDefinitions.ATTACK.qualities.POSITIVE, 'Adversaire mis en difficulté');
  assert.equal(ActionDefinitions.ATTACK.qualities.FAULT, 'Échec terminal');
  assert.equal(last(save(createDraft('UNKNOWN'))).quality, null);
});

test('appui et service restent indépendants, cible adverse contrôlée', () => {
  const d = toggleOption(prepare('SERVICE'), 'serviceStance', 'JUMP');
  assert.equal(last(save(d)).technique, null);
  assert.throws(() => pickZone(d, 'home', 1));
  assert.equal(last(save(pickZone(d, 'away', 1))).targetZone, 1);
  assert.throws(() => logEvent(fresh(), { ...draftInput(d), tempo: 'HIGH' }));
  assert.throws(() => toggleOption(prepare('SET'), 'serviceStance', 'STANDING'));
  assert.throws(() => pickZone(prepare('ATTACK'), 'home', 6));
});

test('tempo, direction, destinataire et intention restent indépendants de l’attaque suivante', () => {
  const pass = options(pickPlayer(prepare('SET'), outside), { technique: 'TEN_FINGERS',
    tempo: 'QUICK', direction: 'BACKWARD', plannedAttackType: 'MIDDLE_3' });
  const result = save(options(prepare('ATTACK'), { attackType: 'PIPE', outcome: 'WINNER' }), save(pass));
  const saved = parseMatch(serializeMatch(archive(awardPoint(result,'home'), pass)));
  const [first, second] = matchTables(saved).events;
  assert.equal(first.tempo, 'QUICK');
  assert.equal(first.direction, 'BACKWARD');
  assert.equal(first.plannedAttackType, 'MIDDLE_3');
  assert.equal(first.attackType, null);
  assert.equal(first.recipientId, outside);
  assert.equal(first.qualityScore, null);
  assert.equal(second.attackType, 'PIPE');
  assert.equal(second.qualityScore, null);
  assert.equal(second.outcome, 'WINNER');
  assert.deepEqual(saved.view.draft, pass);
  assert.deepEqual(summarizeActions(saved.match).byAction.SET.qualities, {});
  assert.throws(() => toggleOption(prepare('SET'), 'tempo', 'BACKWARD'));
  assert.throws(() => toggleOption(prepare('SET'), 'attackType', 'PIPE'));
});

test('position observée, plongeon et pancake ne se déduisent pas mutuellement', () => {
  for (const type of ['RECEPTION', 'DIG']) {
    const draft = observePosition(prepare(type), { x: 0, y: 7.3 });
    const row = matchTables(archive(save(draft))).events[0];
    assert.equal(row.observedX, 0);
    assert.equal(row.observedY, 7.3);
    assert.equal(row.dive, null);
    assert.equal(row.pancake, null);
    assert.throws(() => observePosition(draft, { x: 10, y: 7 }));
  }
  const action = options(prepare('DIG'), { dive: 'YES', pancake: 'NO' });
  assert.equal(last(save(action)).technique, null);
  assert.equal(last(save(action)).pancake, 'NO');
  assert.throws(() => logEvent(fresh(), { ...draftInput(prepare('RECEPTION')), dive: 'YES' }));
});

test('contre simple, double et triple uniquement si la liste est confirmée, sans contact implicite', () => {
  let draft = createDraft('BLOCK');
  for (const [index, id] of [middle, outside, opposite].entries()) {
    draft = pickPlayer(draft, id);
    assert.equal(last(save(draft)).blockerCount, null);
    assert.equal(draft.blockersComplete, null);
    draft = confirmBlockers(draft);
    const session = save(draft);
    const event = last(session);
    assert.equal(event.blockerCount, index + 1);
    assert.equal(event.playerId, null);
    assert.equal(event.blockTouchId, null);
    assert.equal(summarizeActions(session.current).blockParticipations, index + 1);
    assert.equal(summarizeActions(session.current, 'home', middle).blockContacts, 0);
    assert.deepEqual(restoreSession(archive(session)).current, session.current);
  }
  const fourth = pickPlayer(draft, setter);
  assert.equal(fourth.blockersComplete, null);
  assert.equal(last(save(confirmBlockers(fourth))).blockerCount, 4);
  assert.throws(() => logEvent(fresh(), { ...draftInput(draft), blockerCount: 2 }));
  assert.throws(() => confirmBlockers(createDraft('BLOCK')));
});

test('contre ralenti, correction du contact explicite, tentative sans contact et reprise', () => {
  const base = save(createDraft('ATTACK', 'away', 'OUTSIDE_4'));
  const pair = confirmBlockers(pickPlayer(prepare('BLOCK'), outside));
  const withTouch = pickPlayer(focusField(pair, 'blockTouchId'), outside);
  const session = save(toggleOption(withTouch, 'outcome', 'SLOWED'), base);
  assert.equal(session.current.set.events[0].touchedBy, outside);
  assert.equal(summarizeActions(session.current, 'home', middle).blockContacts, 0);
  assert.equal(summarizeActions(session.current, 'home', outside).blockContacts, 1);
  assert.equal(suggestNext(session.current.set).state, 'BUILD');
  const corrected = correctEvent(session, last(session).eventId, { blockTouchId: middle });
  assert.equal(corrected.current.set.events[0].touchedBy, middle);
  assert.deepEqual(restoreSession(archive(corrected)).current, corrected.current);
  assert.throws(() => toggleOption(withTouch, 'outcome', 'NO_CONTACT'));
  assert.throws(() => logEvent(base, { ...draftInput(withTouch), outcome: 'NO_CONTACT' }));
  assert.throws(() => logEvent(base, { ...draftInput(withTouch), blockTouchId: opposite }));
  const missed = save(toggleOption(pair, 'outcome', 'NO_CONTACT'), base);
  assert.equal(missed.current.set.events[0].touchedBy, null);
  assert.equal(suggestNext(missed.current.set).actions[0], 'DIG');
  assert.equal(missed.current.set.score.home, 0);
});

test('une faute objective est comptée une seule fois, une note zéro ne crée pas de faute', () => {
  const failed = save(toggleOption(prepare('SERVICE'), 'outcome', 'FAULT'));
  const collective = toggleCollective(createDraft('FAULT'));
  assert.throws(() => save(collective, failed), /déjà/);
  assert.throws(() => save(prepare('FAULT'), failed), /déjà/);
  const other = save(createDraft('FAULT', 'away'), failed);
  assert.equal(summarizeActions(other.current, 'away').faults, 1);
  assert.equal(summarizeActions(other.current).faults, 1);
  const graded = save(toggleOption(prepare('ATTACK'), 'quality', 'FAULT'));
  assert.equal(summarizeActions(graded.current).faults, 0);
  assert.equal(observationStats(last(graded)).qualityScore, 0);
  const old = logEvent(failed, draftInput(collective), { eventId: 'old', timestamp: new Date().toISOString() });
  assert.deepEqual(matchTables(archive(old)).events.map(row => row.countsAsFault), [true, false]);
  assert.equal(summarizeActions(restoreSession(archive(old)).current).faults, 1);
  assert.equal(summarizeActions(save(collective).current, 'home', setter).faults, 0);
});

test('archive enregistrée avant le catalogue, journal et brouillon anciens inchangés', () => {
  const text = readFileSync(new URL('./fixtures/console-v1.json', import.meta.url), 'utf8');
  const legacy = parseMatch(text);
  assert.deepEqual(legacy, JSON.parse(text));
  const old = restoreSession(legacy);
  const restored = restoreDraft(legacy.view.draft);
  assert.equal(restored.technique, 'JUMP');
  assert.equal(restored.tempo, null);
  assert.equal(restored.direction, null);
  const rows = matchTables(legacy).events;
  assert.equal(rows[0].technique, 'JUMP_FLOAT');
  assert.equal(rows[0].serviceStance, undefined);
  assert.equal(rows[1].technique, 'DIVE');
  assert.equal(rows[1].dive, undefined);
  assert.equal(rows[2].technique, 'OVERHEAD');
  assert.equal(rows[2].tempo, undefined);
  assert.equal(rows[3].blockerCount, null);
  const updated = save(restored, old);
  assert.deepEqual(restoreSession(archive(updated)).current, updated.current);
});

test('une correction d’un geste adverse au format précédent conserve exactement les champs historiques', () => {
  const logged = logEvent(fresh(), { teamId: 'away', actionType: 'ATTACK', attackType: 'PIPE', technique: 'SPIKE' });
  const corrected = correctEvent(logged, last(logged).eventId, { outcome: 'IN_PLAY' });
  const saved = archive(corrected);
  assert.equal(Object.hasOwn(last(corrected), 'blockersComplete'), false);
  assert.deepEqual(restoreSession(saved).current, corrected.current);
});

test('la correction d’une participation réinitialise la complétude, sans conserver un nombre périmé', () => {
  const pair = confirmBlockers(pickPlayer(prepare('BLOCK'), outside));
  const saved = save(pair);
  const event = last(saved);
  const revised = correctEvent(saved, event.eventId, { blockerIds: [middle] });
  assert.equal(last(revised).blockersComplete, null);
  assert.equal(last(revised).blockerCount, null);
  assert.deepEqual(restoreSession(archive(revised)).current, revised.current);
});

test('les raccourcis utilisent les mêmes codes que les boutons des huit gestes', () => {
  for (const [type, techniques] of Object.entries(expected)) {
    const empty = createDraft(type);
    const prepared = prepare(type);
    const def = ActionDefinitions[type];
    assert.equal(optionShortcut(empty, '1', 'actor'), null);
    assert.deepEqual(optionShortcut(empty, '0', 'quality'), { field: 'quality', value: 'FAULT' });
    for (const [index, code] of techniques.entries()) {
      const shortcut = optionShortcut(empty, String(index + 1), 'technique');
      assert.deepEqual(shortcut, { field: 'technique', value: code });
      assert.equal(last(save(toggleOption(prepared, shortcut.field, shortcut.value))).technique, code);
    }
    for (const [digit, code] of Object.entries(def.shortcuts.quality)) {
      const shortcut = optionShortcut(prepared, digit, 'quality');
      assert.deepEqual(shortcut, { field: 'quality', value: code });
      const event = last(save(toggleOption(prepared, shortcut.field, shortcut.value)));
      assert.equal(observationStats(event).qualityScore, Number(digit));
      assert.equal(event.outcome, null);
    }
    assert.equal(optionShortcut(prepared, '9', 'technique'), null);
  }
  assert.equal(optionShortcut(createDraft('UNKNOWN'), '0', 'quality'), null);
  assert.equal(optionShortcut(createDraft('DIG'), '1', 'quality').value, 'NEGATIVE');
});

test('la navigation filtre les champs indisponibles selon l’équipe sans déplacer les principaux', () => {
  for (const [type, def] of Object.entries(ActionDefinitions)) {
    for (const teamId of ['home', 'away']) {
      const { primary, secondary } = fieldsFor(type, teamId);
      const hidden = teamId === 'home' ? def.opponentFields : def.homeFields;
      assert.deepEqual([...primary, ...secondary], [...def.primaryFields, ...def.secondaryFields, ...def.opponentFields].filter(key => !hidden.includes(key)));
      assert.equal(new Set([...primary, ...secondary]).size, primary.length + secondary.length);
    }
  }
  assert.ok(fieldsFor('ATTACK', 'away').secondary.includes('landing'));
  assert.ok(!fieldsFor('BLOCK', 'away').primary.includes('blockTouchId'));
  assert.ok(!fieldsFor('SET', 'away').primary.includes('recipient'));
  assert.ok(fieldsFor('SET', 'home').primary.includes('recipient'));
});

test('le terrain, la validation et la correction contrôlent la cible adverse dans les deux sens', () => {
  for (const type of ['ATTACK', 'SERVICE']) {
    for (const teamId of ['home', 'away']) {
      const base = createMatch({ ...demo, serving: teamId });
      const draft = teamId === 'home' ? prepare(type) : createDraft(type, 'away');
      const opponent = teamId === 'home' ? 'away' : 'home';
      assert.throws(() => pickZone(draft, teamId, 3));
      const input = draftInput(pickZone(draft, opponent, 3));
      assert.throws(() => logEvent(base, { ...input, targetSide: teamId }));
      const saved = logEvent(base, input);
      assert.throws(() => correctEvent(saved, last(saved).eventId, { targetSide: teamId }));
      assert.equal(last(saved).targetSide, opponent);
    }
  }
});

test('une ancienne cible reste lisible et une correction indépendante la préserve', () => {
  const historical = logEvent(fresh(), { ...draftInput(prepare('SERVICE')), targetZone: 4, targetSide: 'home' },
    { eventId: 'legacy-target', timestamp: '2025-01-03T19:00:00Z' });
  const corrected = correctEvent(historical, last(historical).eventId, { quality: 'NEUTRAL' });
  const restored = restoreSession(parseMatch(serializeMatch(archive(corrected))));
  assert.equal(last(restored).targetSide, 'home');
  assert.equal(last(restored).targetZone, 4);
  assert.equal(last(restored).quality, 'NEUTRAL');
  assert.throws(() => correctEvent(restored, last(restored).eventId, { targetZone: 3 }));
});

test('modifier le geste précédent ou la faute suivante ne crée pas de doublon', () => {
  const service = save(prepare('SERVICE'));
  const withFault = save(prepare('FAULT'), service);
  assert.throws(() => correctEvent(withFault, last(service).eventId, { outcome: 'FAULT' }), /deux fois/);
  const failed = save(toggleOption(prepare('SERVICE'), 'outcome', 'FAULT'));
  const withDig = save(prepare('DIG'), failed);
  assert.throws(() => correctEvent(withDig, last(withDig).eventId, { actionType: 'FAULT' }), /deux fois/);
  const historical = correctEvent(withFault, last(service).eventId, { outcome: 'FAULT' }, { replay: true });
  const replayed = restoreSession(archive(historical));
  assert.equal(summarizeActions(replayed.current).faults, 1);
  assert.deepEqual(matchTables(archive(replayed)).events.map(row => row.countsAsFault), [true, false]);
});

test('les fréquences séparent intention, origine réelle, détails négatifs et effectifs confirmés', () => {
  let session = save(options(prepare('SET'), { plannedAttackType: 'PIPE', direction: 'BACKWARD', tempo: 'QUICK' }));
  session = save(options(prepare('ATTACK'), { attackType: 'MIDDLE_3', outcome: 'WINNER' }), session);
  session = awardPoint(session, 'home');
  session = save(options(prepare('DIG'), { dive: 'NO', pancake: 'YES' }), session);
  session = save(prepare('DIG'), session);
  session = save(prepare('BLOCK'), session);
  session = save(confirmBlockers(pickPlayer(prepare('BLOCK'), outside)), session);
  const stats = summarizeActions(restoreSession(archive(session)).current);
  assert.deepEqual(stats.byAction.SET.details, {
    plannedAttackType: { PIPE: 1 }, direction: { BACKWARD: 1 }, tempo: { QUICK: 1 },
  });
  assert.deepEqual(stats.byAction.SET.qualities, {});
  assert.deepEqual(stats.byAction.ATTACK.details, { attackType: { MIDDLE_3: 1 } });
  assert.deepEqual(stats.byAction.DIG.details, { dive: { NO: 1 }, pancake: { YES: 1 } });
  assert.equal(stats.byAction.DIG.total, 2);
  assert.deepEqual(stats.byAction.BLOCK.details, { blockerCount: { 2: 1 } });
  assert.equal(stats.blockContacts, 0);
  assert.deepEqual(summarizeActions(session.current, 'home', setter).byAction.SET.details, stats.byAction.SET.details);
  const old = parseMatch(readFileSync(new URL('./fixtures/console-v1.json', import.meta.url), 'utf8'));
  const previous = summarizeActions(old.match);
  assert.deepEqual(previous.byAction.SERVICE.details, {});
  assert.deepEqual(previous.byAction.SET.details, {});
  assert.deepEqual(previous.byAction.DIG.details, {});
});

test('le brouillon et le journal acceptent les mêmes origines et préservent les codes historiques', () => {
  for (const draft of [
    createDraft('ATTACK', 'away', 'SETTER_DUMP'),
    createDraft('FREE_BALL', 'away', 'FREE_BALL'),
    { ...prepare('ATTACK'), attackType: 'UNKNOWN' },
    { ...prepare('ATTACK'), attackType: 'OTHER' },
  ]) {
    const restored = parseMatch(serializeMatch(archive(save(draft), draft)));
    assert.equal(restored.view.draft.attackType, draft.attackType);
    assert.equal(restored.match.set.events[0].attackType, draft.attackType);
  }
  for (const invalid of [
    createDraft('ATTACK', 'away', 'OTHER'),
    createDraft('ATTACK', 'away', 'FREE_BALL'),
    { ...prepare('ATTACK'), attackType: ['PIPE'] },
    { ...prepare('ATTACK'), technique: ['HIT'] },
  ]) {
    assert.throws(() => save(invalid));
    assert.throws(() => restoreSession(archive(fresh(), invalid)));
  }
});
