import { definitions } from './action-definitions.js';

export const actions = definitions.filter(def => def.shortcut).map(({ code, label, shortcut }) =>
  ({ id: code, label, shortcut }));

export const roles = {
  SETTER: { label: 'Passeur', color: '#215ddd' },
  OPPOSITE: { label: 'Pointu', color: '#ce3857' },
  MIDDLE_1: { label: 'Central 1', color: '#00836e' },
  MIDDLE_2: { label: 'Central 2', color: '#00836e' },
  OUTSIDE_1: { label: 'RA 1', color: '#7942cc' },
  OUTSIDE_2: { label: 'RA 2', color: '#7942cc' },
  LIBERO: { label: 'Libéro', color: '#ffcf43', ink: '#372909' },
};

/** @type {Record<number, {x:number, y:number}>} Display coordinates in metres by post. */
export const positions = {
  4: { x: 1.5, y: 1.22 }, 3: { x: 4.5, y: 1.22 }, 2: { x: 7.5, y: 1.22 },
  5: { x: 1.5, y: 6 }, 6: { x: 4.5, y: 6 }, 1: { x: 7.5, y: 6 },
};

function sampleTeam(side, name, names) {
  const numbers = [9, 7, 12, 4, 11, 6, 5, 14, 8];
  const order = ['SETTER', 'OUTSIDE_1', 'MIDDLE_1', 'OPPOSITE', 'OUTSIDE_2', 'MIDDLE_2', 'LIBERO', 'OUTSIDE_1', 'SETTER'];
  const players = names.map((playerName, i) => ({
    id: side + '-' + i, name: playerName, number: numbers[i], role: order[i],
  }));
  return { name, players };
}

const home = sampleTeam('home', 'Nantes Volley', ['Léo', 'Adam', 'Lucas', 'Simon', 'Hugo', 'Jules', 'Maxime', 'Noé', 'Yanis']);
const away = sampleTeam('away', 'Rennes Volley', ['Louis', 'Sam', 'Tom', 'Eliott', 'Nathan', 'Émile', 'Paul', 'Axel', 'Arthur']);
export const demo = {
  teams: { home, away },
  lineups: { home: home.players.slice(0, 6).map(p => p.id), away: away.players.slice(0, 6).map(p => p.id) },
  serving: 'home',
};
