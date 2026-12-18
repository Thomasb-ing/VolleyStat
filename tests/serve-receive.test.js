import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { demo } from '../data/demo.js';
import { createRotation, changeLibero, onCourt, rotate } from '../src/core/rotation.js';
import { adaptExamples, formation, rotationKeys, validatePlaybook } from '../src/tactics/serve-receive.js';
import { fromSvg, toSvg } from '../src/ui/coordinates.js';
import { parsePlaybook, readTactics, writeTactics } from '../src/storage/tactics.js';

const book = parsePlaybook(await readFile(new URL('../data/tactics/5-1/serve-receive.json', import.meta.url), 'utf8'));
const team = demo.teams.home;
const initial = createRotation(team, demo.lineups.home);

function withLibero(rotation, post) {
  return changeLibero({ team, rotation, rally: 0, serving: false, rules: {} }, 'home-6', post);
}

test('le fichier exemple fournit exactement P1 à P6', () => {
  assert.deepEqual(Object.keys(book.rotations).sort(), ['P1', 'P2', 'P3', 'P4', 'P5', 'P6']);
  assert.equal(book.kind, 'example');
});

function assertProjected(point) {
  const svg = toSvg(point);
  assert.ok(svg.x >= 0 && svg.x <= 900);
  assert.ok(svg.y >= 900 && svg.y <= 1800);
  assert.ok(Math.abs(svg.x - point.x * 100) < 1e-8);
  assert.ok(Math.abs(svg.y - (900 + point.y * 100)) < 1e-8);
  assert.deepEqual(fromSvg(svg), point);
}

for (const [steps, key] of ['P1', 'P6', 'P5', 'P4', 'P3', 'P2'].entries()) {
  test(key + ' · six joueurs, trois zones, ordre à la frappe et projections avec et sans libéro', () => {
    let order = initial;
    for (let i = 0; i < steps; i++) order = rotate(order);
    const plan = book.rotations[key];
    const middle = onCourt(team, order).find(p => p.row === 'back' && p.regular.role.startsWith('MIDDLE'));
    assert.equal(plan.fallback, middle.regular.role);
    for (const rotation of [order, withLibero(order, middle.post)]) {
      const court = onCourt(team, rotation);
      const before = structuredClone(court);
      const view = formation(court, 'reception', book);
      assert.equal(view.key, key);
      assert.deepEqual(view.hints, []);
      assert.equal(view.zones.length, 3);
      assert.equal(new Set(view.zones.map(z => z.playerId)).size, 3);
      const receivers = view.zones.map(z => view.players.find(p => p.id === z.playerId).role);
      assert.deepEqual(receivers.sort(), ['OUTSIDE_1', 'OUTSIDE_2', rotation.libero ? 'LIBERO' : plan.fallback].sort());
      for (const zone of view.zones) {
        assert.ok(zone.points.length >= 3);
        zone.points.forEach(assertProjected);
      }
      assertProjected(view.setterTarget);
      for (const phase of ['reception', 'movement', 'attack']) {
        const { players } = formation(court, phase, book);
        assert.equal(players.length, 6);
        assert.equal(new Set(players.map(p => p.id)).size, 6);
        assert.deepEqual(players.map(p => p.id), court.map(entry => entry.player.id));
        for (const p of players) {
          const member = court.find(entry => entry.post === p.post);
          assert.equal(p.number, member.player.number);
          assert.equal(p.row, member.row);
          assertProjected(p.position);
          assertProjected(p.destination);
          if (phase === 'reception') assert.deepEqual(p.position, plan.positions[p.role]);
          if (phase === 'attack') assert.deepEqual(p.position, plan.attack[p.role]);
          if (phase === 'movement') assert.deepEqual(p.position, p.role === 'SETTER' ? plan.setterTarget : plan.movements[p.role]);
        }
      }
      assert.deepEqual(court, before);
    }
  });
}

test('les alertes ne concernent que la frappe et ne bloquent pas un alignement à égalité', () => {
  const changed = structuredClone(book);
  const plan = changed.rotations.P1;
  const court = onCourt(team, initial);
  plan.positions.SETTER.y = plan.positions.OUTSIDE_1.y;
  assert.deepEqual(formation(court, 'reception', changed).hints, []);
  plan.positions.SETTER.y = 1;
  plan.positions.MIDDLE_1.x = 0;
  assert.equal(formation(court, 'reception', changed).hints.length, 2);
  assert.deepEqual(formation(court, 'attack', changed).hints, []);
  assert.deepEqual(formation(court, 'movement', changed).hints, []);
  assert.equal(formation(court, 'reception', book).hints.length, 0);
});

test('si le libéro couvre un RA, il hérite de sa zone et le central conserve la troisième', () => {
  const court = onCourt(team, withLibero(initial, 5));
  const view = formation(court, 'reception', book);
  assert.equal(view.zones.find(z => z.role === 'OUTSIDE_2').number, 5);
  assert.equal(view.zones.find(z => z.role === 'LIBERO').number, 6);
  assert.deepEqual(view.hints, []);
});

test('la projection inverse borne le glisser-déposer aux lignes du demi-terrain', () => {
  assert.deepEqual(fromSvg({ x: -10, y: 1890 }), { x: 0, y: 9 });
  assert.deepEqual(fromSvg({ x: 990, y: 850 }), { x: 9, y: 0 });
  assert.deepEqual(fromSvg({ x: 473, y: 1334 }), { x: 4.73, y: 4.34 });
});

test('une configuration modifiée fait un aller-retour JSON et local sans modifier les exemples', () => {
  const files = new Map();
  const storage = { getItem: key => files.get(key) ?? null, setItem: (key, text) => files.set(key, text) };
  assert.equal(readTactics(storage), null);
  const edited = structuredClone(book);
  edited.rotations.P1.positions.SETTER.x = 8.1;
  edited.rotations.P6.zones.LIBERO[0].x = 2.8;
  const custom = writeTactics(edited, storage);
  assert.equal(custom.kind, 'custom');
  assert.deepEqual(readTactics(storage), custom);
  assert.deepEqual(parsePlaybook(JSON.stringify(custom)), custom);
  assert.notEqual(book.rotations.P1.positions.SETTER.x, 8.1);
  const broken = structuredClone(edited);
  delete broken.rotations.P2;
  assert.throws(() => writeTactics(broken, storage), /P2/);
  assert.deepEqual(readTactics(storage), custom);
});

test('les imports incomplets, hors limites ou à zones invalides sont refusés', () => {
  assert.throws(() => parsePlaybook('{'), /JSON/);
  for (const key of rotationKeys) {
    const changed = structuredClone(book);
    const plan = changed.rotations[key];
    delete plan.positions.SETTER;
    assert.throws(() => validatePlaybook(changed));
  }
  for (const mutate of [
    p => { p.receivers = ['LIBERO', 'LIBERO', 'OUTSIDE_1']; },
    p => { p.setterTarget.x = 10; },
    p => { p.attack.SETTER.y = -1; },
    p => { p.movements.OPPOSITE.x = '7'; },
    p => { p.zones.LIBERO = [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }]; },
  ]) {
    const changed = structuredClone(book);
    mutate(changed.rotations.P5);
    assert.throws(() => validatePlaybook(changed));
  }
});

test('les exemples couvrent les huit ordres 5-1 autour du passeur, sans déplacer les postes', () => {
  for (const left of [1, 4]) {
    for (const centre of [2, 5]) {
      for (const reverse of [true, false]) {
        const ids = demo.lineups.home;
        const pair = reverse ? [centre, left] : [left, centre];
        const starters = [0, ...pair, 3, ...pair.map(i => (i + 3) % 6)].map(i => ids[i]);
        const order = starters.map(id => team.players.find(p => p.id === id).role);
        const adapted = validatePlaybook(adaptExamples(book, order));
        let rotation = createRotation(team, starters);
        for (let i = 0; i < 6; i++) {
          const court = onCourt(team, rotation);
          const middle = court.find(p => p.row === 'back' && p.player.role.startsWith('MIDDLE'));
          for (const group of [court, onCourt(team, withLibero(rotation, middle.post))]) {
            const view = formation(group, 'reception', adapted);
            assert.deepEqual(view.hints, [], order.join(', ') + ' ' + view.key);
            assert.deepEqual(view.players.map(p => p.id), group.map(entry => entry.player.id));
            assert.equal(adapted.rotations[view.key].fallback, middle.regular.role);
          }
          rotation = rotate(rotation);
        }
      }
    }
  }
  const custom = { ...book, kind: 'custom' };
  assert.equal(adaptExamples(custom, [...book.referenceOrder].reverse()), custom);
});
