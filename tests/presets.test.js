import test from 'node:test';
import assert from 'node:assert/strict';
import { demo } from '../data/demo.js';
import { choicesFor, qualityNumber } from '../data/action-definitions.js';
import { createDraft, draftInput, focusField, pickPlayer, pickZone, toggleOption, confirmBlockers } from '../src/core/action-draft.js';
import { acceptActor, autoRecord, clearField, defaults, forManualSave, hasInput, inputDigit, pointDecision } from '../src/core/assistance.js';
import { changePlayer, correctEvent, courtFor, createMatch, logEvent, removeEvent, validatePoint } from '../src/core/match.js';
import { anticipateNext, prepareDraft, presets, presetActions, presetFields, rosterKey } from '../src/core/presets.js';
import { matchIdentity, parseMatch, restoreSession, serializeMatch, snapshot } from '../src/storage/archive.js';
import { exportCsv } from '../src/storage/csv.js';

const start = (serving = 'home') => createMatch({ ...demo, serving });
const [setter, outside, middle, opposite, other, backMiddle] = demo.lineups.home;
const libero = 'home-6';
const key = id => rosterKey(demo.teams.home.name, id);
const context = (session = start()) => ({
  players: courtFor(session.current, 'home').map(({ player, post }) => ({ ...player, post })).reverse(),
  teamName: session.current.teams.home.name, set: session.current.set,
});
const prepare = (type, config = presets(), session) => prepareDraft(createDraft(type), config, context(session));
const author = (draft, id, config = presets()) => prepareDraft(pickPlayer(focusField(draft, 'actor'), id), config, context());
const save = (session, draft) => logEvent(session, draftInput(draft));
const point = (session, winner) => validatePoint(session, { winner, rallyId: session.current.set.rallyId });
const archive = (session, draft) => snapshot(matchIdentity(), session, { defense: null, reception: null, revisions: [] }, { draft });

test('presets initiaux compatibles avec le catalogue, sans observation ni zone fictive', () => {
  const values = {
    SERVICE: [setter, null, null, 'IN_PLAY'],
    RECEPTION: [null, 'FOREARM', 'POSITIVE', 'IN_PLAY'],
    SET: [setter, 'TEN_FINGERS', 'PERFECT', 'IN_PLAY'],
    ATTACK: [null, 'HIT', null, 'IN_PLAY'],
    DIG: [null, 'FOREARM', 'NEUTRAL', 'IN_PLAY'],
    BLOCK: [null, null, null, null],
    FREE_BALL: [null, 'FOREARM', null, 'IN_PLAY'],
    FAULT: [null, null, null, null],
  };
  for (const { id } of presetActions) {
    const draft = prepare(id);
    assert.deepEqual([draft.suggestedActorId, ...presetFields.map(k => draft[k])], values[id]);
    for (const k of presetFields) if (draft[k]) assert.ok(choicesFor(id, k)[draft[k]]);
    for (const k of ['actorId', 'blockerIds', 'origin', 'destination', 'observedPosition', 'landingZone']) assert.equal(draft[k], null);
    assert.equal(hasInput(draft), false);
    assert.equal(pointDecision(draft, 'INCLUDE'), 'POINT');
    assert.throws(() => draftInput(draft));
  }
  assert.equal(qualityNumber(prepare('DIG').quality), 2);
  assert.equal(qualityNumber(prepare('RECEPTION').quality), 3);
  assert.equal(qualityNumber(prepare('SET').quality), 4);
  const away = createDraft('ATTACK', 'away', 'PIPE');
  assert.equal(prepareDraft(away, presets(), context()), away);
  assert.equal(prepare('SERVICE', presets(), start('away')).suggestedActorId, null);
});

test('priorité au joueur réel et aux choix manuels, même après changement de serveur', () => {
  const config = presets();
  config.general.SERVICE.technique = 'FLAT';
  config.individual[key(setter)] = { SERVICE: { technique: 'FLOAT' } };
  config.individual[key(outside)] = { SERVICE: { technique: 'TOPSPIN', outcome: null } };
  const draft = prepare('SERVICE', config);
  assert.equal(draft.technique, 'FLOAT');
  assert.equal(draft.fieldSources.actorId, 'CONTEXT');
  assert.equal(draft.fieldSources.technique, 'INDIVIDUAL');
  const next = author(draft, outside, config);
  assert.equal(next.fieldSources.actorId, 'MANUAL');
  assert.equal(next.technique, 'TOPSPIN');
  assert.equal(next.outcome, null);
  const otherPlayer = author(next, other, config);
  assert.equal(otherPlayer.technique, 'FLAT');
  assert.equal(otherPlayer.fieldSources.technique, 'GENERAL');
  const noted = toggleOption(pickZone(next, 'away', 5), 'technique', 'OTHER');
  const changed = author(noted, setter, config);
  assert.equal(changed.technique, 'OTHER');
  assert.equal(changed.fieldSources.technique, 'MANUAL');
  assert.deepEqual(changed.destination, noted.destination);
  assert.equal(changed.outcome, 'IN_PLAY');
  assert.equal(draft.actorId, null);
  assert.equal(prepare('DIG', config).technique, 'FOREARM');
});

test('valeur effacée ou confirmée au clavier, jamais écrasée par une nouvelle préférence', () => {
  const draft = prepare('RECEPTION');
  const confirmed = inputDigit(draft, 'quality', '3', context().players, defaults).draft;
  const touched = toggleOption(confirmed, 'technique', 'FOREARM');
  assert.equal(touched.technique, 'FOREARM');
  assert.equal(touched.fieldSources.technique, 'MANUAL');
  const empty = clearField(toggleOption(touched, 'technique', 'FOREARM'), 'outcome');
  const config = presets();
  config.individual[key(outside)] = { RECEPTION: { technique: 'TEN_FINGERS', quality: 'FAULT', outcome: 'FAULT' } };
  const next = author(empty, outside, config);
  assert.equal(next.quality, 'POSITIVE');
  assert.equal(next.technique, null);
  assert.equal(next.outcome, null);
  for (const field of presetFields) assert.equal(next.fieldSources[field], 'MANUAL');
  const zero = inputDigit(next, 'quality', '0', context().players, defaults).draft;
  assert.equal(author(zero, setter).quality, 'FAULT');
});

test('destinataire de la dernière passe, changement de passeur et auteur suggéré désactivable', () => {
  const config = presets();
  config.individual[key(outside)] = { ATTACK: { technique: 'TIP' } };
  const accepted = acceptActor(prepare('SET'), { id: setter });
  assert.equal(hasInput(accepted), true);
  const game = save(start(), pickPlayer(accepted, outside));
  assert.equal(game.current.set.events[0].fieldSources.playerId, 'CONTEXT');
  const hit = prepare('ATTACK', config, game);
  assert.equal(hit.suggestedActorId, outside);
  assert.equal(hit.technique, 'TIP');
  const corrected = correctEvent(game, game.current.set.events[0].eventId, { recipientId: middle });
  assert.equal(prepare('ATTACK', config, corrected).suggestedActorId, middle);
  config.general.ATTACK.actor = null;
  assert.equal(prepare('ATTACK', config, game).suggestedActorId, null);
  config.general.ATTACK.actor = key(opposite);
  assert.equal(prepare('ATTACK', config, game).suggestedActorId, opposite);
  const sub = changePlayer(start(), 'home', { kind: 'substitution', post: 1, playerId: 'home-8' });
  assert.equal(prepare('SET', config, sub).suggestedActorId, 'home-8');
});

test('six rotations du serveur, entrée et sortie du libéro sans hériter de la technique du central', () => {
  const config = presets();
  config.individual[key(outside)] = { SERVICE: { technique: 'FLOAT' } };
  let match = start();
  for (const id of [...demo.lineups.home, setter]) {
    const service = prepare('SERVICE', config, match);
    assert.equal(service.suggestedActorId, id);
    assert.equal(service.technique, id === outside ? 'FLOAT' : null);
    match = point(point(match, 'away'), 'home');
  }
  config.general.RECEPTION.actor = key(libero);
  config.individual[key(libero)] = { RECEPTION: { technique: 'TEN_FINGERS' } };
  config.individual[key(backMiddle)] = { RECEPTION: { technique: 'OTHER' } };
  match = start('away');
  assert.equal(prepare('RECEPTION', config, match).suggestedActorId, null);
  match = changePlayer(match, 'home', { kind: 'libero', post: 6, playerId: libero });
  const reception = prepare('RECEPTION', config, match);
  assert.equal(reception.suggestedActorId, libero);
  assert.equal(reception.technique, 'TEN_FINGERS');
  const selected = inputDigit(reception, 'actor', '6', context(match).players, defaults).draft;
  assert.equal(selected.actorId, libero);
  match = changePlayer(point(match, 'away'), 'home', { kind: 'libero', playerId: null });
  assert.equal(prepare('RECEPTION', config, match).suggestedActorId, null);
  assert.equal(author(prepare('RECEPTION', config, match), backMiddle, config).technique, 'OTHER');
});

test('restauration et désactivation, paramètres propres à l’équipe, choix invalides ignorés', () => {
  const config = presets();
  const initial = structuredClone(config);
  Object.assign(config.general.SERVICE, { actor: null, outcome: null, autoSave: false, anticipate: false });
  config.individual[key(setter)] = { SERVICE: { technique: 'TOPSPIN', quality: null } };
  assert.deepEqual(presets(JSON.parse(JSON.stringify(config))), config);
  assert.equal(prepare('SERVICE', config).outcome, null);
  assert.equal(prepare('SERVICE', config).suggestedActorId, null);
  const different = prepareDraft(pickPlayer(createDraft('SERVICE'), setter), config, { ...context(), teamName: 'Autre équipe' });
  assert.equal(different.technique, null);
  config.general.SET.technique = 'BAD';
  assert.equal(presets(config).general.SET.technique, null);
  assert.deepEqual(presets(), initial);
});

test('validation explicite par geste, anticipation indépendante, contre collectif confirmé', () => {
  const config = presets();
  const rules = config.general.DIG;
  const empty = prepare('DIG');
  const next = author(empty, setter);
  rules.autoSave = true;
  assert.equal(autoRecord(empty, empty, defaults, rules), false);
  assert.equal(autoRecord(empty, next, defaults, rules), true);
  rules.autoSave = false;
  assert.equal(autoRecord(empty, next, { ...defaults, autoSave: true, profile: 'EXPRESS' }, rules), false);
  rules.anticipate = false;
  assert.equal(anticipateNext(save(start(), next).current.set, config), false);
  assert.equal(anticipateNext(start().current.set, config), true);
  const block = prepare('BLOCK');
  const one = pickPlayer(block, middle);
  assert.equal(autoRecord(block, one, defaults, { autoSave: true }), false);
  assert.equal(autoRecord(one, confirmBlockers(one), defaults, { autoSave: true }), true);
});

test('provenances après validation groupée, correction, export CSV et reprise JSON', () => {
  const match = start();
  const draft = toggleOption(prepare('SERVICE'), 'technique', 'FLOAT');
  const confirmed = forManualSave(draft, { id: setter });
  const finalEvent = draftInput(confirmed);
  const scored = validatePoint(match, { winner: 'home', rallyId: match.current.set.rallyId, finalEvent });
  const event = scored.current.set.rallies[0].events[0];
  assert.equal(event.fieldSources.playerId, 'CONTEXT');
  assert.equal(event.fieldSources.technique, 'MANUAL');
  assert.equal(event.fieldSources.outcome, 'GENERAL');
  assert.equal(event.fieldSources.rotationalPosition, 'DERIVED');
  const file = archive(scored, prepare('SERVICE', presets(), scored));
  assert.deepEqual(restoreSession(parseMatch(serializeMatch(file))), scored);
  assert.match(exportCsv(file)['events.csv'], /""outcome"":""GENERAL""/);
  const logged = save(match, confirmed);
  const revised = correctEvent(logged, logged.current.set.events[0].eventId, { outcome: 'ACE' });
  assert.equal(revised.current.set.events[0].fieldSources.outcome, 'MANUAL');
  assert.deepEqual(restoreSession(archive(revised)), revised);
  const legacy = logEvent(start(), { actionType: 'SERVICE', teamId: 'home', playerId: setter });
  assert.equal(restoreSession(archive(legacy)).current.set.events[0].fieldSources, undefined);
});

test('le contact issu de la défense suit les corrections sans modifier les anciennes archives', () => {
  const away = save(start(), createDraft('ATTACK', 'away', 'PIPE'));
  const defended = save(away, author(prepare('DIG'), outside));
  const [attack, dig] = defended.current.set.events;
  assert.equal(attack.fieldSources.touchedBy, 'DERIVED');
  const updated = correctEvent(defended, dig.eventId, { playerId: other });
  assert.equal(updated.current.set.events[0].touchedBy, other);
  const removed = removeEvent(updated, dig.eventId);
  assert.equal(removed.current.set.events[0].fieldSources.touchedBy, undefined);
  assert.deepEqual(restoreSession(archive(removed)), removed);
});

test('un ancien geste corrigé garde ses valeurs historiques sans leur attribuer une source manuelle', () => {
  const logged = logEvent(start(), { teamId: 'home', actionType: 'SERVICE', playerId: setter, technique: 'JUMP' });
  const corrected = correctEvent(logged, logged.current.set.events[0].eventId, { outcome: 'ACE', fieldSources: {} });
  const event = corrected.current.set.events[0];
  assert.equal(event.fieldSources.technique, undefined);
  assert.equal(event.fieldSources.outcome, 'MANUAL');
  assert.equal(event.quality, null);
  assert.deepEqual(restoreSession(archive(corrected)), corrected);
});

test('la reprise du brouillon préserve les champs effacés, le choix du joueur et la provenance', () => {
  const config = presets();
  config.individual[key(outside)] = { RECEPTION: { technique: 'TEN_FINGERS' } };
  const draft = clearField(author(prepare('RECEPTION'), outside, config), 'quality');
  const file = parseMatch(serializeMatch(archive(start(), draft)));
  assert.deepEqual(file.view.draft, draft);
  const resumed = prepareDraft(file.view.draft, config, context(restoreSession(file)));
  assert.equal(resumed.fieldSources.technique, 'INDIVIDUAL');
  assert.equal(resumed.fieldSources.quality, 'MANUAL');
  assert.equal(resumed.quality, null);
  assert.equal(resumed.actorId, outside);
  file.view.draft.fieldSources.technique = 'NOT_A_SOURCE';
  assert.throws(() => restoreSession(file));
});
