import { definitions, opponentOrigins } from '../../data/action-definitions.js';
import { defaults, profiles } from './assistance.js';

/** @typedef {{id:string,label:string,keys:string[]}} Command
 * @typedef {import('./assistance.js').Assistance & {bindings:Record<string,string[]>}} Preferences */
const command = (id, label, ...keys) => ({ id, label, keys });
export const commands = [
  ...definitions.filter(d => d.shortcut).map(d => command(d.id, d.label, d.shortcut)),
  ...['OUTSIDE_4', 'OPPOSITE_2', 'MIDDLE_3', 'PIPE'].map((origin, i) =>
    command('away:' + origin, 'Adversaire · ' + opponentOrigins[origin], 'Alt+' + '4236'[i], 'VBNM'[i])),
  command('won', 'Point gagné', '+', 'G'), command('lost', 'Point perdu', '*', 'L'),
  command('result:win', 'Geste gagnant et point gagné', 'W'),
  command('result:loss', 'Faute ou défense ratée et point perdu', 'Z'),
  command('result:play', 'Ballon en jeu et enregistrement', 'K'),
  command('result:other', 'Contrée perdante, défense exploitable ou contre ralenti', 'Shift+K'),
  command('record', 'Enregistrer', 'Enter'), command('cancel', 'Annuler le brouillon', 'Escape'),
  command('quickEdit', 'Corriger le dernier geste', 'F4'),
  command('undo', 'Annuler la dernière saisie', 'Ctrl+Z', 'Meta+Z'),
  command('next', 'Champ suivant', 'Tab'), command('previous', 'Champ précédent', 'Shift+Tab'),
  command('clear', 'Effacer la valeur', '-', 'Delete'), command('exit', 'Quitter le parcours', 'F8'),
  command('accept', 'Confirmer le joueur proposé', 'Space'),
  command('focus:actor', 'Choisir le joueur', 'J'), command('focus:recipient', 'Destinataire', 'Y'),
  command('focus:technique', 'Technique', 'T'), command('focus:quality', 'Qualité', 'Q'),
  command('focus:destination', 'Destination', 'U'), command('focus:origin', 'Départ', 'I'),
  command('focus:outcome', 'Résultat', 'O'), command('details', 'Plus de détails', 'F2'),
  command('complete', 'Confirmer les contreurs', 'H'), command('collective', 'Faute d’équipe', 'E'),
  ...Array.from({ length: 10 }, (_, n) => command('digit:' + n, 'Valeur ' + n, String(n))),
];
export const defaultBindings = Object.fromEntries(commands.map(({ id, keys }) => [id, keys]));

/** The printed character wins for letters. Physical digit positions also work on
 * unshifted AZERTY and with Option on macOS, where key can be a special character.
 * @param {KeyboardEvent} event */
export function chord(event) {
  const { code = '', key = '', ctrlKey, metaKey, altKey, shiftKey } = event;
  if (['Control', 'Alt', 'AltGraph', 'Meta', 'Shift', 'CapsLock'].includes(key)) return '';
  const row = code.match(/^Digit([0-9])$/);
  let name = key;
  if (code === 'NumpadAdd') name = '+';
  else if (code === 'NumpadMultiply') name = '*';
  else if (code === 'NumpadSubtract') name = '-';
  else if (row && (altKey || !['*', '+'].includes(key))) name = row[1];
  else if (key === ' ') name = 'Space';
  else if (key.length === 1) name = key.toUpperCase();
  if (!name || ['Dead', 'Unidentified', 'Process'].includes(name)) return '';
  const shifted = shiftKey && !/^[0-9+*]$/.test(name);
  return (ctrlKey ? 'Ctrl+' : '') + (metaKey ? 'Meta+' : '') + (altKey ? 'Alt+' : '') +
    (shifted ? 'Shift+' : '') + name;
}

/** @param {KeyboardEvent} event @param {Record<string,string[]>} bindings */
export function shortcutFor(event, bindings = defaultBindings) {
  if (event.defaultPrevented || event.isComposing || event.target?.isContentEditable ||
    event.target?.closest?.('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return null;
  const token = chord(event);
  if (!token) return null;
  return commands.find(({ id }) => bindings[id]?.includes(token))?.id ?? null;
}

export function displayKey(key) {
  return key.replace('Meta+', '⌘ ').replace('Shift+', 'Maj+').replace('Escape', 'Échap')
    .replace('Enter', 'Entrée').replace('Delete', 'Suppr').replace('Space', 'Espace');
}

/** Check the entire mapping before activating it, so keys may be swapped in one edit. */
export function validateBindings(bindings) {
  const seen = new Map();
  for (const { id, label } of commands) {
    const keys = bindings[id];
    if (!Array.isArray(keys) || !keys.length || keys.length > 2) throw new Error('Choisissez une touche pour « ' + label + ' ».');
    for (const key of keys) {
      if (!key || typeof key !== 'string' || key.length > 48) throw new Error('Touche incorrecte.');
      if (seen.has(key)) throw new Error(displayKey(key) + ' est affecté à « ' + seen.get(key) + ' » et « ' + label + ' ».');
      seen.set(key, label);
    }
  }
  return bindings;
}

/** @returns {Preferences} */
export function preferences(saved = {}) {
  const profile = Object.hasOwn(profiles, saved.profile) ? saved.profile : defaults.profile;
  const bindings = { ...defaultBindings, ...saved.bindings };
  // Keep old custom keys when a newly introduced result command uses the same key.
  const used = new Set(Object.values(bindings).flat());
  for (const { id, keys } of commands) {
    if (!id.startsWith('result:') || saved.bindings?.[id]) continue;
    if (Object.values(saved.bindings ?? {}).some(list => Array.isArray(list) && list.includes(keys[0]))) {
      const free = [...'WZKQERTYUIOPASDFGHJLXCVBNM'].map(k => 'Shift+' + k).find(k => !used.has(k));
      if (free) {
        bindings[id] = [free];
        used.add(free);
      }
    }
  }
  validateBindings(bindings);
  return { profile, bindings, advance: saved.advance !== false, skipFilled: saved.skipFilled === true, autoSave: saved.autoSave === true,
    pointPolicy: saved.pointPolicy === 'INCLUDE' ? 'INCLUDE' : 'ASK' };
}
