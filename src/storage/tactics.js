import { validateDefense } from '../tactics/defense.js';
import { validatePlaybook } from '../tactics/serve-receive.js';

const storageKey = 'volley-stat.serve-receive.v1';
export const examplesPath = './data/tactics/5-1/serve-receive.json';

export async function loadExamples() {
  const response = await fetch(examplesPath);
  if (!response.ok) throw new Error('Exemples tactiques indisponibles.');
  return validatePlaybook(await response.json());
}

/** @param {string} text @param {Function} [validate] */
export function parsePlaybook(text, validate = validatePlaybook) {
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error('Le fichier ne contient pas de JSON lisible.'); }
  return validate(data);
}

export function readTactics(storage = window.localStorage) {
  const saved = storage.getItem(storageKey);
  return saved === null ? null : parsePlaybook(saved);
}

export function writeTactics(book, storage = window.localStorage) {
  const custom = validatePlaybook({ ...book, kind: 'custom' });
  storage.setItem(storageKey, JSON.stringify(custom));
  return custom;
}

export function downloadTactics(book) {
  const defense = book.phase === 'defense';
  if (defense) validateDefense(book);
  else validatePlaybook(book);
  const blob = new Blob([JSON.stringify(book, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = defense ? 'defense-5-1.json' : 'reception-5-1.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export const defensePath = './data/tactics/5-1/defense.json';
const defenseKey = 'volley-stat.defense.v1';

export async function loadDefenseExamples() {
  const response = await fetch(defensePath);
  if (!response.ok) throw new Error('Plans défensifs indisponibles.');
  return validateDefense(await response.json());
}

export function readDefense(storage = window.localStorage) {
  const saved = storage.getItem(defenseKey);
  return saved === null ? null : parsePlaybook(saved, validateDefense);
}

export function writeDefense(book, storage = window.localStorage) {
  const custom = validateDefense({ ...book, kind: 'custom' });
  storage.setItem(defenseKey, JSON.stringify(custom));
  return custom;
}
