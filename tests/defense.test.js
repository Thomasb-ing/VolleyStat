import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { demo } from '../data/demo.js';
import { changeLibero, createRotation, onCourt, rotate, rowFor } from '../src/core/rotation.js';
import { attackTypes, latestAttack, undo } from '../src/core/rally.js';
import { awardPoint, createMatch, logAction, logOpponentAttack, observeAttack } from '../src/core/match.js';
import { attackOrigin, defenseFormation, mainAttacks, swapBackAssignments, swapFrontAssignments, validateDefense, variants } from '../src/tactics/defense.js';
import { parsePlaybook, readDefense, writeDefense } from '../src/storage/tactics.js';

const file = await readFile(new URL('../data/tactics/5-1/defense.json', import.meta.url), 'utf8');
const book = parsePlaybook(file, validateDefense);
const team = demo.teams.home;
const initial = createRotation(team, demo.lineups.home);
const court = onCourt(team, initial);
const start = createMatch(demo);
const current = session => latestAttack(session.current.set.entries);

test('origine du point de vue adverse et liste des huit attaques', () => {
  assert.deepEqual(mainAttacks, ['OUTSIDE_4', 'OPPOSITE_2', 'MIDDLE_3', 'PIPE']);
  assert.deepEqual(attackTypes, [...mainAttacks, 'BACKROW_1', 'SETTER_DUMP', 'FREE_BALL', 'UNKNOWN']);
  assert.equal(attackOrigin('OUTSIDE_4').side, 'right');
  assert.equal(attackOrigin('OPPOSITE_2').side, 'left');
  assert.equal(attackOrigin('BACKROW_1').side, 'left');
  assert.equal(attackOrigin('MIDDLE_3').x, 4.5);
  assert.equal(attackOrigin('PIPE').x, 4.5);
  for (const type of attackTypes) {
    const next = logOpponentAttack(start, type);
    assert.deepEqual(current(next), { action: 'opponentAttack', attackType: type, landingZone: null, touchedBy: null });
    assert.equal(next.previous.at(-1).side, 'away');
    assert.deepEqual(undo(next), start);
  }
  assert.throws(() => logOpponentAttack(start, 'INVALID'));
});

for (const [step, key] of ['P1', 'P6', 'P5', 'P4', 'P3', 'P2'].entries()) {
  for (const type of mainAttacks) {
    test(`${key} · ${type} · quatre variantes, avec et sans libéro`, () => {
      let rotation = initial;
      for (let i = 0; i < step; i++) rotation = rotate(rotation);
      const middle = onCourt(team, rotation).find(p => p.row === 'back' && p.player.role.startsWith('MIDDLE'));
      const substituted = changeLibero({ team, rotation, rally: 0, serving: false, rules: {} }, 'home-6', middle.post);
      for (const order of [rotation, substituted]) {
        const members = onCourt(team, order);
        const snapshot = structuredClone(members);
        for (const variant of variants) {
          const view = defenseFormation(members, type, book, variant);
          assert.equal(view.key, key);
          assert.equal(view.blockerCount, variant.startsWith('DOUBLE') ? 2 : 1);
          assert.equal(view.blockers.length, view.blockerCount);
          assert.equal(view.droppers.length, 3 - view.blockerCount);
          assert.equal(new Set(view.players.map(p => p.id)).size, 6);
          assert.deepEqual(view.players.map(p => p.number), members.map(m => m.player.number));
          assert.equal(new Set(view.zones.map(z => z.playerId)).size, 6);
          for (const { post, role, position, blocking } of view.players) {
            assert.ok(position.x >= 0 && position.x <= 9 && position.y >= 0 && position.y <= 9);
            if (rowFor(post) === 'back' || role === 'LIBERO') assert.equal(blocking, false);
          }
          for (const player of [...view.blockers, ...view.droppers]) assert.equal(rowFor(player.post), 'front');
          for (const { position } of view.blockers) {
            if (type === 'OUTSIDE_4') assert.ok(position.x > 4.5);
            if (type === 'OPPOSITE_2') assert.ok(position.x < 4.5);
          }
          assert.deepEqual(new Set(view.players.flatMap(p => p.responsibilities)),
            new Set(['BLOCK', 'SHORT', 'TIP', 'DEEP', 'CROSS', 'LINE']));
        }
        assert.deepEqual(members, snapshot);
      }
    });
  }
}

test('la ligne réelle prévaut même si les coordonnées et le champ row sont trompeurs', () => {
  const members = structuredClone(court);
  members[0].row = 'front';
  const custom = structuredClone(book);
  custom.rotations.P1.OUTSIDE_4.variants.DOUBLE_LINE.positions.OTHER_BACK.y = 0;
  const setter = defenseFormation(members, 'OUTSIDE_4', custom).players.find(p => p.role === 'SETTER');
  assert.equal(setter.position.y, 0);
  assert.equal(setter.blocking, false);
  assert.equal(logAction(start, { action: 'block', player: setter.id }).current.set.events[0].playerId, setter.id);
  assert.doesNotThrow(() => logAction(start, { action: 'block', player: 'home-1' }));
  assert.throws(() => swapFrontAssignments(custom.rotations.P1.OUTSIDE_4.variants.DOUBLE_LINE,
    'OTHER_BACK', 'OTHER_FRONT'), /avant/);
});

test('plan personnalisé, choix des contreurs et aller-retour JSON sans altérer la réception', () => {
  const custom = structuredClone(book);
  const choice = custom.rotations.P1.PIPE;
  choice.variant = 'SINGLE_CROSS';
  const base = choice.variants.SINGLE_CROSS;
  const edited = swapFrontAssignments(base, 'MIDDLE_FRONT', 'OUTSIDE_FRONT');
  choice.variants.SINGLE_CROSS = edited;
  edited.positions.OUTSIDE_FRONT = { x: 4.12, y: 1.15 };
  edited.zones.OUTSIDE_FRONT = [{ x: 1, y: 0 }, { x: 6, y: 1 }, { x: 5, y: 2 }];
  const store = new Map();
  const storage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  const saved = writeDefense(custom, storage);
  assert.equal(saved.kind, 'custom');
  const loaded = readDefense(storage);
  assert.deepEqual(loaded, parsePlaybook(JSON.stringify(saved), validateDefense));
  assert.throws(() => parsePlaybook(file));
  const view = defenseFormation(court, 'PIPE', loaded);
  assert.equal(view.blockerCount, 1);
  assert.equal(view.blockers[0].tacticalRole, 'OUTSIDE_FRONT');
  assert.deepEqual(view.blockers[0].position, { x: 4.12, y: 1.15 });
  assert.equal(view.zones.find(z => z.playerId === view.blockers[0].id).points.length, 3);
  assert.equal(book.rotations.P1.PIPE.variant, 'DOUBLE_CROSS');
  edited.blockers = ['OTHER_BACK'];
  assert.throws(() => writeDefense(custom, storage), /avant/);
  assert.deepEqual(readDefense(storage), loaded);
});

test('un fichier incomplet, un polygone invalide ou un rôle arrière au contre est refusé', () => {
  for (const corrupt of [
    group => { delete group.PIPE; },
    group => { group.MIDDLE_3.variants.SINGLE_CROSS.zones.OTHER_BACK = []; },
    group => { group.OUTSIDE_4.variants.DOUBLE_LINE.positions.MIDDLE_BACK.x = 10; },
    group => { group.OPPOSITE_2.variants.DOUBLE_LINE.blockers[0] = 'OTHER_BACK'; },
    group => { group.PIPE.variants.SINGLE_LINE.blockerCount = 2; },
  ]) {
    const data = structuredClone(book);
    corrupt(data.rotations.P5);
    assert.throws(() => validateDefense(data), /P5/);
  }
});

test('une chute et un point perdu ne désignent jamais de joueur responsable', () => {
  const attack = logOpponentAttack(start, 'OUTSIDE_4');
  const landed = observeAttack(attack, { landingZone: 1 });
  assert.equal(current(landed).touchedBy, null);
  const lost = awardPoint(landed, 'away');
  const point = lost.previous.at(-1);
  assert.deepEqual(point.rallyStart, start.current);
  assert.deepEqual(point.before.set.entries, [{ action: 'opponentAttack', attackType: 'OUTSIDE_4', landingZone: 1, touchedBy: null }]);
  assert.deepEqual(undo(lost), landed);
  assert.deepEqual(undo(landed), attack);
  assert.throws(() => observeAttack(attack, { landingZone: 7 }));
  assert.throws(() => observeAttack(attack, { touchedBy: 'home-8' }));
  assert.throws(() => observeAttack(start, { landingZone: 3 }));
});

test('contacts observés indépendants du plan, plusieurs attaques et annulation', () => {
  const one = logOpponentAttack(start, 'PIPE');
  const block = logAction(one, { action: 'block', player: 'home-1' });
  assert.equal(current(block).touchedBy, 'home-1');
  assert.deepEqual(undo(block), one);
  const two = logOpponentAttack(block, 'UNKNOWN');
  const dig = logAction(two, { action: 'dig', player: 'home-0' });
  assert.equal(current(dig).touchedBy, 'home-0');
  assert.equal(current(dig).landingZone, null);
  const correction = observeAttack(dig, { touchedBy: null, landingZone: 3 });
  assert.equal(current(correction).touchedBy, null);
  assert.equal(correction.current.set.entries[0].touchedBy, 'home-1');
  assert.deepEqual(awardPoint(correction, 'home').previous.at(-1).rallyStart, start.current);
});

test('une permutation de couverture arrière échange zones et placements sans changer les contreurs', () => {
  const plan = book.rotations.P6.PIPE.variants.DOUBLE_CROSS;
  const swapped = swapBackAssignments(plan, 'OTHER_BACK', 'MIDDLE_BACK');
  assert.deepEqual(swapped.positions.OTHER_BACK, plan.positions.MIDDLE_BACK);
  assert.deepEqual(swapped.zones.MIDDLE_BACK, plan.zones.OTHER_BACK);
  assert.deepEqual(swapped.duties.OTHER_BACK, ['CROSS']);
  assert.deepEqual(swapped.blockers, plan.blockers);
  assert.throws(() => swapBackAssignments(plan, 'OTHER_BACK', 'MIDDLE_FRONT'));
});

test('la famille du joueur, pas le numéro du poste, détermine sa mission pour les ordres 5-1 inversés', () => {
  const starters = [0, 2, 1, 3, 5, 4].map(i => demo.lineups.home[i]);
  let order = createRotation(team, starters);
  for (let i = 0; i < 6; i++) {
    const group = onCourt(team, order);
    const view = defenseFormation(group, 'OUTSIDE_4', book, 'DOUBLE_LINE');
    const middle = view.blockers.find(player => player.tacticalRole === 'MIDDLE_FRONT');
    assert.ok(middle.role.startsWith('MIDDLE_'));
    assert.equal(rowFor(middle.post), 'front');
    assert.equal(view.players.find(p => p.role === 'SETTER').blocking, [2,3,4].includes(group.find(p => p.regular.role === 'SETTER').post));
    order = rotate(order);
  }
});
