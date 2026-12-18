import test from 'node:test';
import assert from 'node:assert/strict';
import { demo } from '../data/demo.js';
import { createRotation, onCourt, rotate, rotationName, rowFor } from '../src/core/rotation.js';
import { awardPoint, changePlayer, courtFor, createMatch, LiberoReturnRequired, logAction, startNextSet, suggestedFirstService } from '../src/core/match.js';
import { undo } from '../src/core/rally.js';

const start = (serving = 'home', rules = {}) => createMatch({ ...demo, serving, rules });
const at = (session, post, side = 'home') => courtFor(session.current, side)[post - 1];
const enter = (session, post, side = 'home') => changePlayer(session, side, {
  kind: 'libero', post, playerId: side + '-6',
});
const leave = session => changePlayer(session, 'home', { kind: 'libero', playerId: null });
const replace = (session, post, id) => changePlayer(session, 'home', {
  kind: 'substitution', post, playerId: 'home-' + id,
});
function points(session, side, count) {
  for (let i = 0; i < count; i++) session = awardPoint(session, side);
  return session;
}

test('la permutation des six joueurs suit P1 P6 P5 P4 P3 P2 P1 et revient à l’état initial', () => {
  const team = demo.teams.home;
  const initial = createRotation(team, demo.lineups.home);
  let rotation = initial;
  assert.equal(rotationName(team, rotation), 'P1');
  for (const name of ['P6', 'P5', 'P4', 'P3', 'P2', 'P1']) {
    const before = onCourt(team, rotation);
    rotation = rotate(rotation);
    assert.equal(rotationName(team, rotation), name);
    const after = onCourt(team, rotation);
    for (const member of before) {
      const expected = member.post === 1 ? 6 : member.post - 1;
      assert.equal(after[expected - 1].player.id, member.player.id);
    }
  }
  assert.deepEqual(rotation, initial);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(rowFor), ['back', 'front', 'front', 'front', 'back', 'back']);
  assert.throws(() => rowFor(0));
});

test('numéros, identifiants, postes, rôles, oppositions 5-1 et libéro sont vérifiés', () => {
  const team = demo.teams.home;
  const ids = demo.lineups.home;
  assert.throws(() => createRotation(team, ids.slice(1)), /six/);
  assert.throws(() => createRotation(team, ids.with(1, ids[0])), /distincts/);
  assert.throws(() => createRotation(team, ids.with(1, 'home-6')), /libéro/);
  assert.throws(() => createRotation(team, ids.with(1, 'home-8')), /rôle/);
  assert.throws(() => createRotation(team, ids.with(1, 'inconnu')), /introuvable/);
  const swapped = ids.with(0, ids[1]).with(1, ids[0]);
  assert.throws(() => createRotation(team, swapped), /opposés/);
  assert.doesNotThrow(() => createRotation(team, swapped, false));
  const options = structuredClone(demo);
  options.teams.away.players[8].id = team.players[0].id;
  assert.throws(() => createMatch(options), /identifiants/);
  options.teams.home.players[0].number = team.players[1].number;
  assert.throws(() => createMatch(options), /maillot/);
  assert.throws(() => start('home', { setsToWin: 0 }));
  assert.throws(() => start('other'));
});

for (const serving of ['home', 'away']) {
  for (const winner of ['home', 'away']) {
    test(`service ${serving}, point ${winner} — seule l’équipe en reprise tourne`, () => {
      const initial = start(serving);
      const next = awardPoint(initial, winner);
      const { set } = next.current;
      assert.equal(set.serving, winner);
      for (const side of ['home', 'away']) {
        const rotated = side === winner && winner !== serving;
        assert.equal(set.score[side], Number(side === winner));
        assert.equal(set.rotations[side].turn, Number(rotated));
        assert.equal(at(next, 1, side).player.id, at(initial, rotated ? 2 : 1, side).player.id);
      }
      assert.deepEqual(undo(next), initial);
    });
  }
}

test('24-24 exige deux points d’écart, puis une nouvelle composition et un premier service', () => {
  const tied = points(points(start(), 'home', 24), 'away', 24);
  const lead = awardPoint(tied, 'away');
  assert.equal(lead.current.set.winner, null);
  const won = awardPoint(lead, 'away');
  assert.equal(won.current.set.winner, 'away');
  assert.equal(won.current.winner, null);
  assert.equal(suggestedFirstService(won.current), 'away');
  assert.throws(() => awardPoint(won, 'away'));
  assert.throws(() => startNextSet(tied, demo.lineups, 'home'));
  const lineups = { ...demo.lineups, home: demo.lineups.home.with(0, 'home-8') };
  const second = startNextSet(won, lineups, 'away');
  assert.equal(second.current.set.number, 2);
  assert.equal(second.current.set.serving, 'away');
  assert.equal(at(second, 1).player.id, 'home-8');
  assert.deepEqual(second.current.set.score, { home: 0, away: 0 });
  assert.equal(second.current.completed[0].score.away, 26);
  assert.deepEqual(undo(second), won);
  assert.deepEqual(undo(won), lead);
});

test('à deux sets partout, le cinquième se joue à 15 avec deux points d’écart', () => {
  let session = start();
  for (const side of ['home', 'away', 'home', 'away']) {
    session = points(session, side, 25);
    assert.equal(session.current.winner, null);
    if (session.current.set.number === 4) assert.equal(suggestedFirstService(session.current), null);
    session = startNextSet(session, demo.lineups, 'away');
  }
  assert.equal(session.current.set.target, 15);
  session = points(points(session, 'home', 14), 'away', 14);
  const ball = awardPoint(session, 'home');
  assert.equal(ball.current.set.winner, null);
  const win = awardPoint(ball, 'home');
  assert.equal(win.current.winner, 'home');
  assert.deepEqual(win.current.setsWon, { home: 3, away: 2 });
  assert.throws(() => startNextSet(win, demo.lineups, 'home'));
  assert.throws(() => awardPoint(win, 'home'));
  assert.deepEqual(undo(win), ball);
});

test('le format et les seuils locaux sont configurables', () => {
  const first = points(start('away', { setsToWin: 2, target: 3, margin: 1, decidingTarget: 2 }), 'away', 3);
  const second = points(startNextSet(first, demo.lineups, 'home'), 'home', 3);
  const third = startNextSet(second, demo.lineups, 'away');
  assert.equal(points(third, 'away', 2).current.winner, 'away');
});

test('entrée et sortie du libéro sans modifier les six titulaires ni les changements classiques', () => {
  const initial = start();
  const active = enter(initial, 6);
  assert.equal(at(active, 6).player.role, 'LIBERO');
  assert.deepEqual(at(active, 6).regular, at(initial, 6).player);
  assert.deepEqual(active.current.set.rotations.home.lineup, initial.current.set.rotations.home.lineup);
  assert.throws(() => leave(active), /échange/);
  assert.throws(() => enter(initial, 3), /arrière/);
  assert.throws(() => enter(initial, 1), /servir/);
  assert.throws(() => replace(active, 6, 7), /revenir/);
  assert.throws(() => replace(initial, 6, 6), /libéro/);
  const back = leave(awardPoint(active, 'home'));
  assert.deepEqual(at(back, 6), at(initial, 6));
  assert.equal(back.current.set.rotations.home.changes.length, 0);
  assert.deepEqual(undo(active), initial);
});

test('le libéro suit le central de 6 en 5 puis le retour en 4 demande confirmation', () => {
  const five = awardPoint(enter(start('away'), 6), 'home');
  assert.equal(at(five, 5).player.role, 'LIBERO');
  const before = awardPoint(five, 'away');
  assert.throws(() => awardPoint(before, 'home'), LiberoReturnRequired);
  const after = awardPoint(before, 'home', { confirmReturn: true });
  assert.equal(at(after, 4).player.role, 'MIDDLE_2');
  assert.equal(after.current.set.rotations.home.libero, null);
  assert.deepEqual(undo(after), before);
  assert.equal(at(before, 5).player.role, 'LIBERO');
});

test('la sortie pour servir et les adaptations locales restent explicites', () => {
  const waiting = enter(start('away'), 1);
  const serving = awardPoint(leave(awardPoint(waiting, 'away')), 'home');
  assert.equal(at(serving, 6).player.role, 'SETTER');
  const local = enter(start('home', { liberoServe: true, liberoInterval: false }), 1);
  assert.equal(at(local, 1).player.role, 'LIBERO');
  assert.equal(at(leave(local), 1).player.role, 'SETTER');
  assert.throws(() => enter(start('home', { middleOnly: true }), 5), /centraux/);
});

test('remplacement classique, rotation, retour du titulaire et limites par set', () => {
  const changed = replace(start('away'), 2, 7);
  assert.equal(at(changed, 2).player.number, 14);
  assert.throws(() => replace(changed, 2, 1), /échange/);
  const rotated = awardPoint(changed, 'home');
  assert.equal(at(rotated, 1).player.number, 14);
  assert.throws(() => replace(rotated, 1, 8), /titulaire/);
  const returned = replace(rotated, 1, 1);
  assert.equal(at(returned, 1).player.number, 7);
  assert.throws(() => replace(returned, 1, 7), /déjà/);
  assert.throws(() => replace(returned, 6, 7), /déjà/);
  assert.throws(() => replace(start('home', { maxChanges: 0 }), 2, 7), /Limite/);
  assert.deepEqual(undo(returned), rotated);
});

test('chaque point conserve les deux états et restitue tous les détails de l’échange', () => {
  const active = enter(replace(start('away'), 2, 7), 6);
  const action = logAction(active, { action: 'receive', player: 'home-6' });
  assert.throws(() => replace(action, 1, 8), /échanges/);
  assert.equal(logAction(action, { action: 'serve', player: 'home-6' }).current.set.serving, 'away');
  assert.throws(() => logAction(active, { action: 'receive', player: 'home-5' }));
  const snapshot = structuredClone(action);
  const after = awardPoint(action, 'home');
  const point = after.previous.at(-1);
  assert.equal(point.type, 'point');
  assert.deepEqual(point.rallyStart, active.current);
  assert.deepEqual(point.before, snapshot.current);
  assert.deepEqual(point.after, after.current);
  assert.deepEqual(after.current.set.entries, []);
  assert.deepEqual(undo(after), snapshot);
  assert.deepEqual(undo(undo(after)), active);
});

test('les six reprises de service sur des échanges réels ramènent les deux équipes à P1', () => {
  const initial = start();
  let session = initial;
  for (const expected of ['P6', 'P5', 'P4', 'P3', 'P2', 'P1']) {
    session = awardPoint(awardPoint(session, 'away'), 'home');
    const { teams, set } = session.current;
    for (const side of ['home', 'away']) assert.equal(rotationName(teams[side], set.rotations[side]), expected);
  }
  assert.deepEqual(session.current.set.rotations, initial.current.set.rotations);
  assert.deepEqual(session.current.set.score, { home: 6, away: 6 });
});

test('la rotation suit le poste initial réel du passeur et le serveur occupe le poste 1', () => {
  const ids = demo.lineups.home;
  const home = [...ids.slice(3), ...ids.slice(0, 3)];
  const session = createMatch({ ...demo, lineups: { ...demo.lineups, home } });
  assert.equal(rotationName(session.current.teams.home, session.current.set.rotations.home), 'P4');
  assert.equal(at(session, 4).row, 'front');
  assert.equal(logAction(session, { action: 'serve', player: ids[0] }).current.set.events[0].rotationalPosition, 4);
  const served = logAction(session, { action: 'serve', player: ids[3] });
  const action = logAction(served, { action: 'dig', player: ids[0] });
  const point = awardPoint(action, 'home').previous.at(-1);
  assert.deepEqual(point.rallyStart, session.current);
  assert.equal(point.before.set.entries.length, 2);
});

test('le central arrière revient pour servir après un tour de rotation complet', () => {
  let session = enter(start('away'), 6);
  session = awardPoint(session, 'home');
  session = leave(session);
  for (let i = 0; i < 4; i++) session = awardPoint(awardPoint(session, 'away'), 'home');
  assert.equal(at(session, 1).player.id, 'home-5');
  assert.equal(session.current.set.serving, 'home');
  assert.throws(() => enter(session, 1), /servir/);
  assert.doesNotThrow(() => logAction(session, { action: 'serve', player: 'home-5' }));
});

test('nouveau set sans libéro ni remplacement actif et annulation de la transition', () => {
  let session = replace(start(), 2, 7);
  session = enter(session, 6);
  session = points(session, 'home', 25);
  const next = startNextSet(session, demo.lineups, 'away');
  assert.deepEqual(next.current.set.rotations, start().current.set.rotations);
  assert.deepEqual(undo(next), session);
});

test('le libéro adverse revient lui aussi sur confirmation sans toucher à notre ordre', () => {
  const initial = enter(start(), 5, 'away');
  assert.throws(() => awardPoint(initial, 'away'), LiberoReturnRequired);
  const session = awardPoint(initial, 'away', { confirmReturn: true });
  assert.equal(at(session, 4, 'away').player.id, 'away-4');
  assert.deepEqual(session.current.set.rotations.home, initial.current.set.rotations.home);
  assert.deepEqual(undo(session), initial);
});
