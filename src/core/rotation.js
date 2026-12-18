/** @typedef {'SETTER'|'OPPOSITE'|'OUTSIDE_1'|'OUTSIDE_2'|'MIDDLE_1'|'MIDDLE_2'|'LIBERO'} Role */
/** @typedef {{id:string, number:number, name:string, role:Role}} Player */
/** @typedef {{name:string, players:Player[]}} Team */
/** @typedef {{starters:string[], slots:string[]}} Lineup Initial and current IDs in starting order, indexed from zero. */
/** @typedef {{out:string, in:string, slot:number, rally:number}} Substitution */
/**
 * @typedef {object} RotationState
 * @property {Lineup} lineup
 * @property {number} turn Number of clockwise steps modulo six.
 * @property {{playerId:string, regularId:string}|null} libero
 * @property {number|null} lastLiberoChange Completed rallies at the last change.
 * @property {Substitution[]} changes
 */

export const roleNames = ['SETTER', 'OPPOSITE', 'OUTSIDE_1', 'OUTSIDE_2', 'MIDDLE_1', 'MIDDLE_2', 'LIBERO'];
export const posts = [1, 2, 3, 4, 5, 6];

export function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

/** @param {Team} team */
export function validateTeam(team) {
  requireValid(team.name.trim(), 'Indiquez le nom de l’équipe.');
  const numbers = new Set();
  const ids = new Set();
  for (const player of team.players) {
    requireValid(typeof player.id === 'string' && player.id.trim() && !ids.has(player.id), 'Identifiant de joueur absent ou dupliqué.');
    requireValid(Number.isSafeInteger(player.number) && player.number > 0 && !numbers.has(player.number),
      'Chaque numéro de maillot doit être un entier positif unique dans son équipe.');
    requireValid(player.name.trim() && roleNames.includes(player.role), 'Complétez le nom et le rôle de chaque joueur.');
    ids.add(player.id);
    numbers.add(player.number);
  }
  requireValid(team.players.filter(p => p.role === 'LIBERO').length <= 2, 'Deux libéros au maximum par équipe.');
}

/** @param {Team} team @param {string} id @returns {Player} */
export function getPlayer(team, id) {
  const player = team.players.find(p => p.id === id);
  requireValid(player, 'Joueur introuvable dans cet effectif.');
  return player;
}

/** @param {Team} team @param {string[]} starters IDs in starting posts 1 through 6.
 * @param {boolean} [standard] @returns {RotationState} */
export function createRotation(team, starters, standard = true) {
  validateTeam(team);
  requireValid(starters?.length === 6 && new Set(starters).size === 6, 'Affectez six joueurs distincts aux postes 1 à 6.');
  const roles = posts.map(post => getPlayer(team, starters[post - 1]).role);
  requireValid(!roles.includes('LIBERO'), 'Le libéro doit commencer hors des six postes.');
  if (standard) {
    requireValid(new Set(roles).size === 6, 'En 5-1, chaque rôle hors libéro doit apparaître une fois.');
    for (const [first, second, pair] of [
      ['SETTER', 'OPPOSITE', 'Le passeur et le pointu'],
      ['MIDDLE_1', 'MIDDLE_2', 'Les deux centraux'],
      ['OUTSIDE_1', 'OUTSIDE_2', 'Les deux réceptionneurs-attaquants'],
    ]) {
      requireValid(Math.abs(roles.indexOf(first) - roles.indexOf(second)) === 3, `${pair} doivent être opposés.`);
    }
  }
  return {
    lineup: { starters: [...starters], slots: [...starters] },
    turn: 0, libero: null, lastLiberoChange: null, changes: [],
  };
}

/** @param {RotationState} rotation @returns {RotationState} */
export function rotate(rotation) {
  return { ...rotation, turn: (rotation.turn + 1) % 6 };
}

export function rowFor(post) {
  requireValid(posts.includes(post), 'Poste attendu entre 1 et 6.');
  return post >= 2 && post <= 4 ? 'front' : 'back';
}

/** @param {RotationState} rotation @param {number} post */
function slotFor(rotation, post) {
  requireValid(posts.includes(post), 'Poste attendu entre 1 et 6.');
  return (post - 1 + rotation.turn) % 6;
}

/** @param {Team} team @param {RotationState} rotation
 * @returns {{post:number,row:string,regular:Player,player:Player}[]} */
export function onCourt(team, rotation) {
  return posts.map(post => {
    const regular = getPlayer(team, rotation.lineup.slots[slotFor(rotation, post)]);
    const player = rotation.libero?.regularId === regular.id
      ? getPlayer(team, rotation.libero.playerId) : regular;
    return { post, row: rowFor(post), regular, player };
  });
}

/** @param {Team} team @param {RotationState} rotation @returns {string|null} */
export function rotationName(team, rotation) {
  const setters = onCourt(team, rotation).filter(entry => entry.regular.role === 'SETTER');
  return setters.length === 1 ? `P${setters[0].post}` : null;
}

/** @param {Team} team @param {RotationState} rotation @param {boolean} serving
 * @param {import('./match.js').Rules} rules */
export function needsReturn(team, rotation, serving, rules) {
  if (!rotation.libero) return false;
  const entry = onCourt(team, rotation).find(item => item.player.id === rotation.libero.playerId);
  return entry.row === 'front' || (entry.post === 1 && serving && !rules.liberoServe);
}

/** @typedef {{team:Team, rotation:RotationState, serving:boolean, rally:number, rules:import('./match.js').Rules}} Context */
/** @param {Context} context @param {string|null} playerId Null requests a return.
 * @param {number} [post] @returns {RotationState} */
export function changeLibero({ team, rotation, serving, rally, rules }, playerId, post) {
  requireValid(!rules.liberoInterval || rotation.lastLiberoChange !== rally,
    'Un échange terminé doit séparer deux changements de libéro.');
  if (playerId === null) {
    requireValid(rotation.libero, 'Aucun libéro sur le terrain.');
    return { ...rotation, libero: null, lastLiberoChange: rally };
  }
  requireValid(!rotation.libero, 'Faites d’abord sortir le libéro en jeu.');
  requireValid(getPlayer(team, playerId).role === 'LIBERO', 'Sélectionnez un libéro.');
  requireValid(rowFor(post) === 'back', 'Le libéro ne peut entrer qu’en ligne arrière.');
  requireValid(post !== 1 || !serving || rules.liberoServe, 'Le libéro ne peut pas servir.');
  const regular = onCourt(team, rotation)[post - 1].regular;
  requireValid(!rules.middleOnly || regular.role.startsWith('MIDDLE_'), 'Remplacement limité aux centraux arrière.');
  return { ...rotation, libero: { playerId, regularId: regular.id }, lastLiberoChange: rally };
}

/** @param {Context} context @param {number} post @param {string} incoming @returns {RotationState} */
export function substitute({ team, rotation, rules, rally }, post, incoming) {
  const { lineup, changes, libero } = rotation;
  const slot = slotFor(rotation, post);
  const outgoing = lineup.slots[slot];
  const starter = lineup.starters[slot];
  requireValid(libero?.regularId !== outgoing, 'Faites d’abord revenir le joueur remplacé par le libéro.');
  requireValid(!lineup.slots.includes(incoming), 'Ce joueur est déjà dans la composition.');
  requireValid(getPlayer(team, incoming).role !== 'LIBERO', 'Utilisez le changement de libéro.');
  requireValid(changes.length < rules.maxChanges, 'Limite de remplacements atteinte pour ce set.');
  if (rules.strictChanges) {
    if (outgoing === starter) {
      requireValid(!changes.some(change => change.slot === slot), 'Ce titulaire est déjà revenu en jeu.');
      requireValid(!lineup.starters.includes(incoming) && !changes.some(change => change.in === incoming),
        'Ce joueur a déjà participé au set.');
    } else {
      requireValid(incoming === starter, 'Seul le titulaire de cet emplacement peut revenir.');
      requireValid(!changes.some(change => change.slot === slot && change.rally === rally), 'Attendez un échange terminé avant le retour du titulaire.');
    }
  }
  const slots = [...lineup.slots];
  slots[slot] = incoming;
  return { ...rotation, lineup: { ...lineup, slots },
    changes: [...changes, { out: outgoing, in: incoming, slot, rally }] };
}
