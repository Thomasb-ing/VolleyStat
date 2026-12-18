import test from 'node:test';
import assert from 'node:assert/strict';
import { toSvg } from '../src/ui/coordinates.js';

test('le filet relie les deux origines et mesure neuf mètres', () => {
  assert.deepEqual(toSvg({ x: 0, y: 0 }), { x: 0, y: 900 });
  assert.deepEqual(toSvg({ x: 9, y: 0 }), { x: 900, y: 900 });
  assert.deepEqual(toSvg({ x: 0, y: 0 }, 'away'), toSvg({ x: 0, y: 0 }));
});

test('les lignes de fond sont à neuf mètres du filet, de part et d’autre', () => {
  assert.deepEqual(toSvg({ x: 9, y: 9 }), { x: 900, y: 1800 });
  assert.deepEqual(toSvg({ x: 9, y: 9 }, 'away'), { x: 900, y: 0 });
});

test('les coordonnées décimales conservent la même échelle sur les deux axes', () => {
  const position = Object.freeze({ x: 4.25, y: 3 });
  assert.deepEqual(toSvg(position), { x: 425, y: 1200 });
  assert.deepEqual(toSvg(position, 'away'), { x: 425, y: 600 });
});
