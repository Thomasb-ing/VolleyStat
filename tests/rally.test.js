import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordAction, recordPoint, undo } from '../src/core/rally.js';

const score = Object.freeze({ home: 18, away: 16 });
const receive = { action: 'receive', player: 5 };
const pass = { action: 'set', player: 9 };
const initial = createSession({ score, entries: [] });

test('les actions restent dans l’ordre sans modifier les états précédents', () => {
  const first = recordAction(initial, receive);
  const next = recordAction(first, pass);
  assert.deepEqual(initial.current.entries, []);
  assert.deepEqual(first.current.entries, [receive]);
  assert.deepEqual(next.current, { entries: [receive, pass], score });
  assert.deepEqual(undo(next), first);
});

test('l’annulation remonte aussi les entrées fictives et s’arrête à zéro', () => {
  const demo = createSession({ score, entries: [receive, pass] });
  assert.deepEqual(undo(demo).current.entries, [receive]);
  assert.deepEqual(undo(undo(demo)), initial);
  assert.equal(undo(initial), initial);
});

test('un point manuel vide l’échange et ne modifie que le score choisi', () => {
  const rally = recordAction(initial, receive);
  const won = recordPoint(rally, 'home');
  assert.deepEqual(won.current, { score: { home: 19, away: 16 }, entries: [] });
  const lost = recordPoint(won, 'away');
  assert.deepEqual(lost.current, { score: { home: 19, away: 17 }, entries: [] });
  assert.deepEqual(undo(undo(lost)), rally);
});

test('annuler après un nouvel échange restaure les actions puis le score précédent', () => {
  const rally = recordAction(initial, receive);
  const afterPoint = recordPoint(rally, 'away');
  const next = recordAction(afterPoint, pass);
  assert.deepEqual(undo(next), afterPoint);
  assert.deepEqual(undo(undo(next)), rally);
  assert.deepEqual(recordAction(undo(next), receive).current.entries, [receive]);
});
