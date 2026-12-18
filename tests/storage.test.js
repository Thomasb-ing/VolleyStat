import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { demo } from '../data/demo.js';
import { awardPoint, changePlayer, correctEvent, createMatch, logEvent, logOpponentAttack, observeAttack,
  removeEvent, reopenLastRally, setEndCause, startNextSet, validatePoint } from '../src/core/match.js';
import { undo } from '../src/core/rally.js';
import { matchIdentity, snapshot, duplicateMatch, restoreSession, serializeMatch, parseMatch, importStatus,
  retainPlans, currentFormations, schemaVersion } from '../src/storage/archive.js';
import { exportCsv, matchTables, csvText } from '../src/storage/csv.js';
import { zipCsv } from '../src/storage/download.js';
import { openDatabase } from '../src/storage/database.js';

const book = async name => JSON.parse(await readFile(new URL('../data/tactics/5-1/' + name + '.json', import.meta.url)));
const tactics = { reception: await book('serve-receive'), defense: await book('defense'), revisions: [] };
const view = { phase: 'defense', detailed: true, pendingAction: 'block', suggested: false, selectedPlayer: 'home-6',
  toggles: { 'defense-zones': false }, overrides: [['P1-PIPE', 'SINGLE_CROSS']] };
const make = session => snapshot(matchIdentity(), session, tactics, view);
const play = (session, actionType, playerId, other = {}) => logEvent(session, { actionType, playerId, teamId: 'home', ...other });
const roundTrip = session => restoreSession(parseMatch(serializeMatch(make(session))));

function interrupted() {
  let session = createMatch(demo);
  session = changePlayer(session, 'home', { kind: 'libero', post: 6, playerId: 'home-6' });
  session = changePlayer(session, 'home', { kind: 'substitution', post: 2, playerId: 'home-7' });
  session = awardPoint(play(session, 'SERVICE', 'home-0', { outcome: 'FAULT' }), 'away');
  session = play(session, 'RECEPTION', 'home-6', { quality: 'POSITIVE', observedPosition: { x: 0, y: 7.25 } });
  session = play(session, 'SET', 'home-0');
  session = play(session, 'ATTACK', 'home-7', { attackType: 'OUTSIDE_4', originZone: 4, targetZone: 1 });
  session = logOpponentAttack(session, 'PIPE');
  session = play(session, 'DIG', 'home-4');
  session = correctEvent(session, session.current.set.events.at(-1).eventId, { playerId: 'home-6' });
  session = observeAttack(session, { landingZone: 5 });
  session = removeEvent(session, session.current.set.events[1].eventId);
  return setEndCause(session, 'ATTACK');
}

test('reprise en plein échange avec changements, correction, suppression, cause, rôles et annulations', () => {
  const original = interrupted();
  const archive = make(original);
  const parsed = parseMatch(serializeMatch(archive));
  assert.equal(parsed.schemaVersion, schemaVersion);
  assert.deepEqual(parsed, archive);
  const restored = restoreSession(parsed);
  assert.deepEqual(restored, original);
  assert.equal(restored.current.set.events.at(-2).touchedBy, 'home-6');
  assert.equal(restored.current.set.events.at(-1).tacticalRole, 'LIBERO');
  assert.deepEqual(undo(undo(restored)), undo(undo(original)));
  assert.equal(restored.current.teams, undo(restored).current.teams);
  const command = { rallyId: restored.current.set.rallyId, winner: 'home' };
  const closed = validatePoint(restored, command);
  const resumed = roundTrip(closed);
  assert.equal(validatePoint(resumed, command), resumed);
  assert.deepEqual(reopenLastRally(resumed), original);
});

test('la reprise exacte fonctionne après chaque étape, même juste avant une annulation', () => {
  const { previous } = interrupted();
  for (const [i, step] of previous.entries()) {
    const session = { current: step.after, previous: previous.slice(0, i + 1) };
    assert.deepEqual(roundTrip(session), session);
  }
  assert.deepEqual(roundTrip(createMatch(demo)).previous, []);
});

test('sets terminés, deuxième composition, changement de serveur et point de match sont réversibles', () => {
  let session = createMatch({ ...demo, rules: { setsToWin: 2, margin: 1, target: 1 } });
  session = awardPoint(session, 'home');
  session = startNextSet(session, { ...demo.lineups, home: demo.lineups.home.with(0, 'home-8') }, 'away');
  session = awardPoint(session, 'home');
  const restored = roundTrip(session);
  assert.deepEqual(restored, session);
  assert.equal(restored.current.winner, 'home');
  assert.deepEqual(undo(undo(restored)), undo(undo(session)));
  assert.equal(matchTables(make(restored)).sets.length, 2);
});

test('une confirmation de retour du libéro est rejouée une seule fois', () => {
  let session = changePlayer(createMatch({ ...demo, serving: 'away' }), 'home', { kind: 'libero', post: 5, playerId: 'home-6' });
  session = awardPoint(session, 'home', { confirmReturn: true });
  assert.deepEqual(roundTrip(session), session);
  session = changePlayer(session, 'away', { kind: 'libero', post: 6, playerId: 'away-6' });
  session = awardPoint(session, 'home');
  session = changePlayer(session, 'away', { kind: 'libero', playerId: null });
  assert.deepEqual(roundTrip(session), session);
});

test('réimporter un même fichier ne génère ni nouveau match ni remplacement silencieux', () => {
  const original = make(interrupted());
  const imported = parseMatch('\uFEFF' + serializeMatch(original));
  assert.equal(importStatus(undefined, imported), 'new');
  assert.equal(importStatus(original, imported), 'identical');
  const newer = snapshot(original, awardPoint(restoreSession(original), 'away'), tactics);
  assert.equal(importStatus(newer, imported), 'conflict');
  const copy = duplicateMatch(imported);
  assert.notEqual(copy.matchId, original.matchId);
  assert.equal(copy.copyOf, original.matchId);
  assert.deepEqual(restoreSession(copy), restoreSession(original));
  copy.match.teams.home.name = 'Copie';
  assert.equal(original.match.teams.home.name, demo.teams.home.name);
});

test('les versions inconnues et les fichiers incomplets ou altérés sont refusés avant écriture', () => {
  const original = make(interrupted());
  for (const version of [undefined, 0, '1', schemaVersion + 1]) {
    assert.throws(() => parseMatch(serializeMatch({ ...original, schemaVersion: version })), /Version/);
  }
  assert.throws(() => parseMatch('bad'), /JSON/);
  for (const corrupt of [
    file => { file.match.set.score.home++; },
    file => { file.match.set.events[0].playerId = 'absent'; },
    file => { file.history.pop(); },
    file => { file.history[0].type = 'invalid'; },
    file => { file.history[2].event.eventId = file.firstRallyId; },
    file => { delete file.tactics.defense.rotations.P6; },
    file => { file.view.phase = 'unknown'; },
  ]) {
    const invalid = structuredClone(original);
    corrupt(invalid);
    assert.throws(() => parseMatch(serializeMatch(invalid)));
  }
});

test('les anciennes variantes personnalisées restent disponibles après édition et réimportation', () => {
  const original = structuredClone(tactics);
  original.defense.kind = 'custom';
  const formation = currentFormations(original).find(item => item.tacticalFormationId === '5-1/defense/P1/PIPE/SINGLE_CROSS');
  const session = play(createMatch(demo), 'DIG', 'home-1', formation);
  const first = snapshot(matchIdentity(), session, original);
  const changed = structuredClone(original);
  changed.defense.rotations.P1.PIPE.variants.SINGLE_CROSS.positions.MIDDLE_BACK.x += 0.1;
  changed.revisions = retainPlans(original, first.history);
  const imported = parseMatch(serializeMatch(snapshot(first, session, changed)));
  const tables = matchTables(imported);
  const variants = tables.tactical_formations.filter(item => item.tacticalFormationId === formation.tacticalFormationId);
  assert.equal(variants.length, 2);
  assert.equal(variants.find(item => !item.active).tacticalVersion, tables.events[0].tacticalVersion);
  assert.deepEqual(JSON.parse(variants.find(item => !item.active).plan), formation.plan);
});

test('les sept tables contiennent les gestes observés et toutes les clés de jointure, échange incomplet compris', () => {
  const archive = make(interrupted());
  const tables = matchTables(archive);
  assert.equal(tables.events.length, 5);
  assert.equal(tables.rallies.length, 2);
  assert.equal(tables.players.length, 18);
  assert.equal(tables.tactical_formations.length, 108);
  for (const event of tables.events) {
    assert.equal(event.matchId, archive.matchId);
    assert.ok(tables.rallies.some(row => row.rallyId === event.rallyId));
    assert.ok(tables.sets.some(row => row.setId === event.setId));
    for (const id of [event.homeLineupId, event.awayLineupId]) assert.equal(tables.lineups.filter(row => row.lineupId === id).length, 6);
    if (event.playerId) assert.ok(tables.players.some(row => row.teamId === event.teamId && row.playerId === event.playerId));
  }
  const csv = exportCsv(archive);
  assert.deepEqual(Object.keys(csv).sort(), ['events.csv', 'lineups.csv', 'matches.csv', 'players.csv', 'rallies.csv', 'sets.csv', 'tactical_formations.csv']);
  const [header, ...lines] = csv['events.csv'].slice(1).trimEnd().split('\r\n');
  const rows = lines.map(line => Object.fromEntries(header.split(',').map((field, i) => [field, line.split(',')[i]])));
  assert.equal(rows[0].status, 'completed');
  assert.equal(rows[1].observedX, '0');
  assert.equal(rows[1].observedY, '7.25');
  assert.equal(rows[3].teamId, 'away');
  for (const key of ['playerId', 'quality', 'outcome', 'homeAfter', 'awayAfter', 'observedX', 'rallyWinner']) assert.equal(rows[3][key], '');
  assert.equal(rows[3].status, 'in_progress');
  assert.equal(rows[3].touchedBy, 'home-6');
  assert.equal(rows[3].contactEventId, rows[4].eventId);
});

test('CSV UTF-8, cellules absentes, guillemets, accents et protection des noms dans Excel', () => {
  const text = csvText('name blank count', [{ name: 'Éric, "Lo"\nParis', blank: null, count: 0 }, { name: '=2+2' }]);
  assert.equal(text, '\uFEFFname,blank,count\r\n"Éric, ""Lo""\nParis",,0\r\n\'=2+2,,\r\n');
  assert.match(exportCsv(make(createMatch(demo)))['events.csv'], /contactEventId,qualityScore,.*plannedAttackType,dive,pancake\r\n$/);
});

test('le ZIP contient les sept fichiers UTF-8 sans modifier les octets CSV', async () => {
  const files = exportCsv(make(interrupted()));
  const bytes = Buffer.from(await zipCsv(files).arrayBuffer());
  let offset = 0;
  for (const [filename, data] of Object.entries(files)) {
    assert.equal(bytes.readUInt32LE(offset), 0x04034b50);
    const length = bytes.readUInt32LE(offset + 18);
    const start = offset + 30;
    offset = start + bytes.readUInt16LE(offset + 26);
    assert.equal(bytes.toString('utf8', start, offset), filename);
    assert.equal(bytes.toString('utf8', offset, offset + length), data);
    offset += length;
  }
  assert.equal(bytes.readUInt32LE(offset), 0x02014b50);
  assert.equal(bytes.readUInt16LE(bytes.length - 12), 7);
});

test('un navigateur sans IndexedDB signale explicitement l’indisponibilité', async () => {
  await assert.rejects(openDatabase(null), /IndexedDB/);
});

test('une révision tactique manquante ou modifiée empêche l’import de la sauvegarde', () => {
  const original = structuredClone(tactics);
  const plan = currentFormations(original)[0];
  const session = play(createMatch({ ...demo, serving: 'away' }), 'RECEPTION', 'home-1', plan);
  const file = snapshot(matchIdentity(), session, structuredClone(original));
  file.tactics.reception.rotations.P1.positions.SETTER.x += 0.1;
  assert.throws(() => parseMatch(serializeMatch(file)), /tactique manquante/);
  file.tactics.revisions = retainPlans(original, file.history);
  assert.deepEqual(roundTrip(session), session);
  assert.deepEqual(restoreSession(file), session);
  file.tactics.revisions[0].plan.positions.SETTER.x += 1;
  assert.throws(() => parseMatch(serializeMatch(file)), /tactique invalide/);
});

test('la suppression du dernier geste laisse un échange vide et reste annulable après interruption', () => {
  const action = logOpponentAttack(createMatch(demo), 'MIDDLE_3');
  const cleared = removeEvent(action, action.current.set.events[0].eventId);
  const file = make(cleared);
  assert.equal(matchTables(file).events.length, 0);
  assert.equal(matchTables(file).rallies.length, 0);
  assert.deepEqual(undo(restoreSession(parseMatch(serializeMatch(file)))), action);
});
