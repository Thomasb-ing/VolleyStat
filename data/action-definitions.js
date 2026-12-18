/** Stable codes are stored in events. Numbers are presentation and keyboard shortcuts. */
export const qualityCodes = ['FAULT', 'NEGATIVE', 'NEUTRAL', 'POSITIVE', 'PERFECT'];
const commonOrigins = {
  OUTSIDE_4: 'Poste 4', OPPOSITE_2: 'Poste 2', MIDDLE_3: 'Centre', PIPE: 'PIPE',
  BACKROW_1: 'Arrière poste 1',
};
export const attackOrigins = { ...commonOrigins, OTHER: 'Autre' };
// In the tactical view a free ball is an incoming ball, recorded as its own gesture.
export const opponentReturns = { ...commonOrigins, SETTER_DUMP: 'Deuxième main', FREE_BALL: 'Ballon facile', UNKNOWN: 'Indéterminée' };
export const opponentOrigins = Object.fromEntries(Object.entries(opponentReturns).filter(([id]) => id !== 'FREE_BALL'));
export const blockSizes = { 1: 'Simple', 2: 'Double', 3: 'Triple', 4: '4 joueurs', 5: '5 joueurs', 6: '6 joueurs' };
const hands = { FOREARM: 'Manchette', TEN_FINGERS: 'Dix doigts', ONE_HAND: 'Une main', OTHER: 'Autre' };
const oldHands = { OVERHEAD: 'Haute' };
const yesNo = { YES: 'Oui', NO: 'Non' };
const play = { IN_PLAY: 'Ballon maintenu en jeu' };
const fault = { FAULT: 'Faute' };
const winner = { WINNER: 'Point gagnant' };
const unknown = { UNKNOWN: 'Inconnu' };
const direct = { DIRECT_RETURN: 'Retour direct' };
export const compactResults = { IN_PLAY: 'En jeu', DIRECT_RETURN: 'Renvoi', WINNER: 'Gagnant',
  BLOCKED_POINT: 'Contrée', SLOWED: 'Ralenti', NO_CONTACT: 'Sans contact' };
export const shortLabels = {
  'Adversaire avantagé': 'Avantage adv.', 'Adversaire mis en difficulté': 'Adv. en difficulté',
  'Point gagnant': 'Gagnant', 'Échec terminal': 'Échec', 'Défavorable': 'Négatif', 'Favorable': 'Positif',
};

export const fieldLabels = {
  record: 'Validation', technique: 'Technique', quality: 'Qualité', outcome: 'Résultat', serviceStance: 'Appui au service',
  tempo: 'Tempo', direction: 'Direction', plannedAttackType: 'Origine offensive prévue',
  attackType: 'Origine offensive', dive: 'Plongeon', pancake: 'Pancake', observedPosition: 'Position réelle',
  recipient: 'Destinataire', destination: 'Destination', origin: 'Départ', touch: 'Contact',
  landing: 'Chute', blockers: 'Contreurs', teamFault: 'Faute d’équipe', blockTouchId: 'Contact réel',
  blockersComplete: 'Liste complète', blockerCount: 'Contre confirmé', actor: 'Joueur',
};

/**
 * @typedef {object} ActionDefinition
 * @property {string} id Stable event actionType
 * @property {string} code Compatibility key for icons and compact entries
 * @property {string} label
 * @property {string|null} shortcut
 * @property {string} instruction
 * @property {Record<string,string>} techniques
 * @property {Record<string,string>} legacyTechniques Readable, never offered as new observations
 * @property {Record<string,string>} qualities
 * @property {Record<string,string>} outcomes
 * @property {Record<string,Record<string,string>>} options
 * @property {string[]} primaryFields
 * @property {string[]} secondaryFields
 * @property {string[]} homeFields Only available for our players during live entry
 * @property {string[]} opponentFields Only available for the opponent during live entry
 * @property {Record<string,Record<string,string>>} opponentOptions
 * @property {Record<string,string>} labels
 * @property {Record<string,Record<string,string>>} shortcuts Digit to stable code for each option group
 * @property {string[]} keyboardOrder
 * @property {Record<string,string>} courtModes
 * @property {{actor:string,targetSide?:string,suggest?:string,maxBlockers?:number,preventDuplicate?:boolean}} validation
 */
function define(id, code, label, shortcut, instruction, spec) {
  const { techniques = {}, legacyTechniques = {}, grades = [], outcomes = {}, details = {},
    fields = [], modes = {}, validation = {}, secondary = [], opponentFields = [], homeFields = [],
    opponentOptions = {}, labels = {}, keyboardOrder = [] } = spec;
  const qualities = Object.fromEntries(grades.map((text, i) => [qualityCodes[i], text]));
  const options = { technique: techniques, quality: qualities, outcome: outcomes, ...details };
  const primaryFields = ['technique', 'quality', 'outcome'].filter(key => Object.keys(options[key]).length);
  primaryFields.push(...fields);
  const secondaryFields = [...Object.keys(details), ...secondary, 'origin'];
  return {
    id, code, label, shortcut, instruction, techniques, legacyTechniques, qualities, outcomes, options,
    homeFields, opponentOptions, labels: { ...fieldLabels, ...labels },
    shortcuts: {
      outcome: Object.fromEntries(Object.keys(outcomes).map((value, i) => [i + 1, value])),
      technique: Object.fromEntries(Object.keys(techniques).map((value, i) => [i + 1, value])),
      quality: Object.fromEntries(Object.keys(qualities).map(value => [qualityNumber(value), value])),
    },
    primaryFields, secondaryFields, opponentFields, keyboardOrder: [...keyboardOrder, 'record'],
    courtModes: { actor: 'SELECT_ACTOR', origin: 'SELECT_ORIGIN', destination: 'SELECT_DESTINATION', ...modes },
    validation: { actor: 'required', ...validation },
  };
}

/** @type {Record<string,ActionDefinition>} */
export const ActionDefinitions = {
  SERVICE: define('SERVICE', 'serve', 'Service', 'S', 'Sélectionnez le serveur', {
    keyboardOrder: 'actor technique quality destination'.split(' '),
    techniques: { FLOAT: 'Flottant', TOPSPIN: 'Smashé lifté', FLAT: 'Tendu', OTHER: 'Autre' },
    legacyTechniques: { JUMP_FLOAT: 'Sauté flottant', JUMP: 'Smashé', UNDERHAND: 'Cuillère' },
    grades: ['Faute', 'Facile', 'Neutre', 'Gênant', 'Optimal'],
    outcomes: { ACE: 'Ace', ...fault, ...play, ...unknown },
    fields: ['destination'], details: { serviceStance: { STANDING: 'Au sol', JUMP: 'En suspension' } },
    validation: { suggest: 'server', targetSide: 'away' },
  }),
  RECEPTION: define('RECEPTION', 'receive', 'Réception', 'R', 'Sélectionnez le réceptionneur', {
    keyboardOrder: 'actor technique quality'.split(' '),
    techniques: { FOREARM: 'Manchette', TEN_FINGERS: 'Dix doigts', OTHER: 'Autre' },
    legacyTechniques: { ...oldHands, ONE_HAND: 'Une main' },
    grades: ['Faute', 'Négative', 'Exploitable', 'Positive', 'Parfaite'],
    outcomes: { ...play, ...direct, ...winner, ...fault },
    homeFields: ['recipient'], secondary: ['observedPosition', 'destination', 'recipient'], modes: { recipient: 'SELECT_RECIPIENT', observedPosition: 'SELECT_OBSERVED_POSITION' },
  }),
  SET: define('SET', 'set', 'Passe', 'P', 'Sélectionnez le passeur', {
    keyboardOrder: 'actor recipient technique quality'.split(' '),
    techniques: { TEN_FINGERS: 'Dix doigts', FOREARM: 'Manchette', ONE_HAND: 'Une main', OTHER: 'Autre' },
    legacyTechniques: { ...oldHands, JUMP: 'En suspension' },
    grades: ['Faute', 'Difficile', 'Exploitable', 'Positive', 'Parfaite'],
    outcomes: { ...play, ...winner, ...fault }, fields: ['recipient'], validation: { suggest: 'setter' }, homeFields: ['recipient'], modes: { recipient: 'SELECT_RECIPIENT' },
    details: {
      tempo: { HIGH: 'Haute', QUICK: 'Rapide', FLAT: 'Tendue', OTHER: 'Autre' },
      direction: { FORWARD: 'Avant', BACKWARD: 'Arrière', OTHER: 'Autre' },
      plannedAttackType: attackOrigins,
    }, secondary: ['destination'],
  }),
  ATTACK: define('ATTACK', 'attack', 'Attaque', 'A', 'Sélectionnez l’attaquant', {
    keyboardOrder: 'actor technique quality destination'.split(' '),
    techniques: { HIT: 'Frappée', ROLL_SHOT: 'Enroulée', TIP: 'Feinte ou bidouille', OTHER: 'Autre' },
    legacyTechniques: { SPIKE: 'Smash', ROLL: 'Placée', WIPE: 'Block-out' },
    grades: ['Échec terminal', 'Adversaire avantagé', 'Neutre', 'Adversaire mis en difficulté', 'Point gagnant'],
    outcomes: { ...winner, FAULT: 'Faute directe', BLOCKED_POINT: 'Contrée pour un point adverse', ...play, ...unknown },
    fields: ['destination'], validation: { suggest: 'recipient', targetSide: 'away' }, details: { attackType: attackOrigins },
    opponentOptions: { attackType: opponentOrigins },
    opponentFields: ['landing', 'touch'], modes: { touch: 'SELECT_CONTACT', landing: 'SELECT_LANDING' },
  }),
  DIG: define('DIG', 'dig', 'Défense', 'D', 'Sélectionnez le défenseur', {
    keyboardOrder: 'actor technique quality'.split(' '),
    techniques: hands, legacyTechniques: { ...oldHands, DIVE: 'Plongeon' },
    grades: ['Faute', 'Négative', 'Exploitable', 'Positive', 'Parfaite'],
    outcomes: { ...play, ...direct, ...fault }, details: { dive: yesNo, pancake: yesNo },
    homeFields: ['recipient'], secondary: ['observedPosition', 'destination', 'recipient'], modes: { recipient: 'SELECT_RECIPIENT', observedPosition: 'SELECT_OBSERVED_POSITION' },
  }),
  BLOCK: define('BLOCK', 'block', 'Contre', 'C', 'Sélectionnez les contreurs', {
    keyboardOrder: 'blockers outcome'.split(' '),
    techniques: { ACTIVE: 'Offensif', SOFT: 'Amorti' },
    grades: ['Échec', 'Défavorable', 'Neutre', 'Favorable', 'Optimal'],
    outcomes: { WINNER: 'Contre gagnant', SLOWED: 'Ballon ralenti', ...play, ...fault,
      NO_CONTACT: 'Tentative sans contact', ...unknown },
    homeFields: ['blockersComplete', 'blockTouchId'], fields: ['blockersComplete', 'blockTouchId'], secondary: ['destination'],
    modes: { blockers: 'SELECT_BLOCKERS', blockTouchId: 'SELECT_BLOCK_CONTACT' },
    validation: { actor: 'participants', maxBlockers: 6 },
  }),
  FREE_BALL: define('FREE_BALL', 'free', 'Free ball', 'F', 'Sélectionnez le joueur', {
    keyboardOrder: 'actor technique destination'.split(' '),
    techniques: hands, legacyTechniques: oldHands,
    grades: ['Faute', 'Facile', 'Neutre', 'Gênant', 'Optimal'],
    outcomes: { ...play, ...winner, ...fault }, fields: ['destination'], opponentFields: ['landing', 'touch'], modes: { touch: 'SELECT_CONTACT', landing: 'SELECT_LANDING' },
  }),
  FAULT: define('FAULT', 'fault', 'Faute', 'X', 'Sélectionnez le joueur ou la faute d’équipe', {
    keyboardOrder: 'actor technique'.split(' '),
    techniques: { NET: 'Filet', ROTATION: 'Rotation', ILLEGAL_CONTACT: 'Contact irrégulier',
      CROSSING: 'Franchissement', OTHER: 'Autre' },
    legacyTechniques: { DOUBLE: 'Double', FOUR: '4 touches' },
    labels: { technique: 'Type de faute' }, homeFields: ['teamFault'],
    grades: ['Faute'], fields: ['teamFault'], secondary: ['destination'],
    validation: { actor: 'individualOrTeam', preventDuplicate: true },
  }),
  UNKNOWN: define('UNKNOWN', 'unknown', 'Action non identifiée', null, 'Enregistrez le geste', {
    validation: { actor: 'optional' }, secondary: ['destination'],
  }),
};

export const definitions = Object.values(ActionDefinitions);
export const detailKeys = [...new Set(definitions.flatMap(def => Object.keys(def.options)))]
  .filter(key => !['technique', 'quality', 'outcome', 'attackType'].includes(key));

export function choicesFor(type, field, teamId = 'home') {
  const def = ActionDefinitions[type];
  return (teamId === 'away' && def?.opponentOptions?.[field]) || def?.options?.[field] || {};
}

/** Older home observations could use the opponent vocabulary. Keep these codes readable. */
export function validAttackType(type, teamId, value) {
  if (value === null) return true;
  if (typeof value !== 'string') return false;
  if (value === 'FREE_BALL') return type === 'FREE_BALL';
  return type === 'ATTACK' && (Object.hasOwn(choicesFor(type, 'attackType', teamId), value) ||
    Object.hasOwn(opponentOrigins, value));
}

export function qualityNumber(quality) {
  const index = qualityCodes.indexOf(quality);
  return index < 0 ? null : index;
}

/** Visible button groups. The assisted keyboard path is a subset of the available controls.
 * @param {string} type @param {'home'|'away'} teamId */
export function fieldsFor(type, teamId) {
  const def = ActionDefinitions[type];
  const excluded = teamId === 'home' ? def.opponentFields : def.homeFields;
  const fields = [...def.primaryFields, ...def.secondaryFields, ...def.opponentFields].filter(key => !excluded.includes(key));
  return {
    primary: fields.filter(key => def.primaryFields.includes(key)),
    secondary: fields.filter(key => !def.primaryFields.includes(key)),
  };
}

/** A target constraint is expressed from the perspective of our own team. */
export function requiredTargetSide(type, teamId) {
  const target = ActionDefinitions[type]?.validation.targetSide;
  if (!target) return null;
  return teamId === 'home' ? target : target === 'home' ? 'away' : 'home';
}
