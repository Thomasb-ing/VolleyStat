import { body, submit, errorBox, node, openPanel, field, input, select, button } from './dialog.js';
import { roles } from '../../data/demo.js';
import { changePlayer, courtFor, createMatch, isDeciding, sides, startNextSet, suggestedFirstService } from '../core/match.js';
import { posts, roleNames, rotationName } from '../core/rotation.js';

function pairSelector(teams, selected, description) {
  return select(sides.map(side => [side, teams[side].name]), selected, description);
}

function playerText(player) {
  return `N° ${player.number} · ${player.name} · ${roles[player.role].label}`;
}

function rosterEditor(team, starters, locked, side) {
  const panel = node('div', '', 'roster');
  const name = input(team.name, 'Nom de l’équipe');
  name.readOnly = locked;
  panel.append(field(side === 'home' ? 'Notre équipe' : 'Adversaire', name));
  const rows = new Map();
  const heading = node('div', '', 'roster-row columns');
  for (const title of ['N°', 'Nom', 'Rôle permanent', 'Départ']) heading.append(node('span', title));
  panel.append(heading);
  const list = node('div');
  panel.append(list);
  let sequence = 0;

  function add(player) {
    const row = node('div', '', 'roster-row');
    const number = input(player.number, 'Numéro', 'number');
    const fullName = input(player.name, 'Nom du joueur');
    const role = select(roleNames.map(id => [id, roles[id].label]), player.role, 'Rôle permanent');
    role.disabled = locked;
    number.readOnly = fullName.readOnly = locked;
    const start = starters.indexOf(player.id) + 1;
    const post = select([[0, 'Banc'], ...posts.map(p => [p, 'Poste ' + p])], start, 'Poste de départ');
    rows.set(player.id, { number, fullName, role, post });
    post.dataset.previous = post.value;
    post.onchange = () => {
      for (const item of rows.values()) {
        if (item.post !== post && post.value !== '0' && item.post.value === post.value) {
          item.post.value = post.dataset.previous;
          item.post.dataset.previous = item.post.value;
        }
      }
      post.dataset.previous = post.value;
      refreshServer();
    };
    function syncRole() {
      post.disabled = role.value === 'LIBERO';
      if (post.disabled) post.value = post.dataset.previous = '0';
    }
    role.onchange = () => { syncRole(); refreshServer(); };
    syncRole();
    row.append(number, fullName, role, post);
    if (!locked) {
      const remove = button('×', () => { rows.delete(player.id); row.remove(); refreshServer(); });
      remove.setAttribute('aria-label', 'Retirer ce joueur');
      row.append(remove);
    }
    list.append(row);
  }
  team.players.forEach(add);
  if (!locked) panel.append(button('+ Ajouter un joueur', () => {
    let id;
    do { id = side + '-new-' + sequence++; } while (rows.has(id));
    add({ id, number: '', name: '', role: 'OUTSIDE_1' });
    rows.get(id).number.focus();
  }));

  const first = node('p', '', 'server-preview');
  function refreshServer() {
    const server = [...rows.values()].find(item => item.post.value === '1');
    first.textContent = server ? `Poste 1 · N° ${server.number.value} ${server.fullName.value}` : 'Attribuez le poste 1.';
  }
  panel.oninput = refreshServer;
  panel.insertBefore(first, heading);
  refreshServer();
  function read() {
    const lineup = Array(6).fill(null);
    const players = Array.from(rows, ([id, row]) => {
      if (row.post.value !== '0') lineup[Number(row.post.value) - 1] = id;
      return { id, number: row.number.valueAsNumber, name: row.fullName.value.trim(), role: row.role.value };
    });
    return { team: { name: name.value.trim(), players }, lineup };
  }
  return { panel, read, name };
}

function ruleEditor(rules) {
  const panel = node('details');
  const summary = node('summary');
  panel.append(summary);
  const grid = node('div', '', 'rule-grid');
  const fields = {};
  for (const [key, title] of Object.entries({
    setsToWin: 'Sets gagnants', target: 'Points par set', decidingTarget: 'Set décisif',
    margin: 'Écart minimal', maxChanges: 'Changements par set',
  })) {
    fields[key] = input(rules[key], title, 'number');
    grid.append(field(title, fields[key]));
  }
  function updateSummary() {
    summary.textContent = 'Format et règles · ' + fields.setsToWin.value + ' sets gagnants';
  }
  updateSummary();
  fields.setsToWin.oninput = updateSummary;
  panel.append(grid);
  for (const [key, title] of Object.entries({
    home51: 'Vérifier le 5-1 de notre équipe', away51: 'Vérifier le 5-1 adverse',
    strictChanges: 'Limiter les retours aux paires titulaire–remplaçant',
    liberoInterval: 'Exiger un échange entre deux changements de libéro',
    middleOnly: 'Limiter le libéro aux centraux arrière', liberoServe: 'Autoriser le service du libéro',
  })) {
    const box = input('', title, 'checkbox');
    box.checked = rules[key];
    fields[key] = box;
    const label = field(title, box);
    label.className = 'check';
    panel.append(label);
  }
  return { panel, read: () => Object.fromEntries(Object.entries(fields).map(([key, item]) =>
    [key, item.type === 'checkbox' ? item.checked : item.valueAsNumber])) };
}

/** @param {import('../core/match.js').MatchSession} session @param {Function} update */
export function openSetup(session, update) {
  const { current: state } = session;
  const { teams, set, rules, winner } = state;
  const next = Boolean(set.winner && !winner);
  const reset = !next && session.previous.length > 0;
  const editors = {};
  const format = ruleEditor(rules);
  const firstSide = next ? suggestedFirstService(state) : set.firstServing;
  const serving = pairSelector(teams, firstSide || '', 'Premier service');
  if (!firstSide) {
    serving.add(new Option('Après tirage au sort…', ''), 0);
    serving.value = '';
  }
  const confirmReset = input('', 'Confirmer un nouveau match', 'checkbox');
  const title = next ? `Composition · Set ${set.number + 1}` : reset ? 'Nouveau match' : 'Composition initiale';
  openPanel(title, next ? 'Démarrer le set' : 'Démarrer le match', () => {
    if (reset && !confirmReset.checked) throw new Error('Confirmez le démarrage du nouveau match.');
    const lineups = {};
    const rosters = {};
    for (const side of sides) {
      const { team, lineup } = editors[side].read();
      rosters[side] = team;
      lineups[side] = lineup;
      if (lineup.includes(null)) throw new Error(`${team.name} — Affectez les six postes de départ.`);
    }
    const result = next ? startNextSet(session, lineups, serving.value)
      : createMatch({ teams: rosters, lineups, serving: serving.value, rules: format.read() });
    update(result, 'Composition validée.');
  });
  body.append(field('Premier service · joueur au poste 1', serving));
  if (next) {
    const hint = node('p', isDeciding(rules, set.number + 1)
      ? 'Set décisif · Indiquez le résultat du tirage au sort.'
      : 'Le premier service est proposé en alternance avec le set précédent.');
    serving.onchange = () => {
      if (firstSide) hint.textContent = serving.value !== firstSide
        ? 'Adaptation locale · Le premier service déroge à l’alternance FIVB.'
        : 'Premier service en alternance avec le set précédent.';
    };
    body.append(hint);
  } else body.append(format.panel);
  const switcher = node('div', '', 'switcher');
  body.append(switcher);
  sides.forEach((side, index) => {
    const editor = rosterEditor(teams[side], set.rotations[side].lineup.starters, next, side);
    editors[side] = editor;
    editor.name.oninput = () => {
      serving.options[index + (firstSide ? 0 : 1)].textContent = editor.name.value;
    };
    const tab = button(index === 0 ? 'Notre équipe' : 'Adversaire', () => {
      sides.forEach((key, i) => {
        editors[key].panel.hidden = key !== side;
        switcher.children[i].setAttribute('aria-pressed', key === side);
      });
    });
    tab.setAttribute('aria-pressed', index === 0);
    switcher.append(tab);
    editor.panel.hidden = index !== 0;
    body.append(editor.panel);
  });
  if (reset) {
    const warning = field('Démarrer un autre match et conserver le précédent dans Matchs', confirmReset);
    warning.className = 'check warning';
    body.append(warning);
  }
}

export function openLineups(session, update) {
  const { current: state } = session;
  if (!session.previous.length || state.set.winner) {
    openSetup(session, update);
    return;
  }
  openPanel('Compositions en jeu', '', null);
  for (const side of sides) {
    const team = state.teams[side];
    const label = rotationName(team, state.set.rotations[side]);
    body.append(node('h3', team.name + (label ? ' · ' + label : '')));
    const table = node('table');
    const header = table.createTHead().insertRow();
    for (const text of ['Poste', 'Ligne', 'Sur le terrain', 'Ordre de rotation']) header.append(node('th', text));
    const rows = table.createTBody();
    for (const { post, row, player, regular } of courtFor(state, side)) {
      const line = rows.insertRow();
      const serving = state.set.serving === side && post === 1;
      const cells = [post, row === 'front' ? 'Avant' : 'Arrière',
        playerText(player) + (serving ? ' · Service' : ''), regular === player ? 'Identique' : playerText(regular)];
      for (const text of cells) line.insertCell().textContent = text;
    }
    body.append(table);
  }
  body.append(button('Préparer un nouveau match', () => openSetup(session, update)));
}

export function openChanges(session, update) {
  const state = session.current;
  const teamSelect = pairSelector(state.teams, 'home', 'Équipe');
  const kind = select([['libero', 'Libéro'], ['substitution', 'Remplacement classique']], 'libero', 'Type');
  const choices = node('div', '', 'choices');
  let request;
  openPanel('Changements', 'Valider', () => {
    update(changePlayer(session, teamSelect.value, request()), 'Changement validé.');
  });
  body.append(field('Équipe', teamSelect), field('Type de changement', kind), choices);
  function refresh() {
    errorBox.textContent = '';
    choices.replaceChildren();
    const side = teamSelect.value;
    const rotation = state.set.rotations[side];
    const court = courtFor(state, side);
    const libero = kind.value === 'libero';
    const current = court.find(entry => entry.player.role === 'LIBERO');
    submit.disabled = false;
    if (libero && current) {
      choices.append(node('p', `Sortie de ${playerText(current.player)}. Retour au poste ${current.post} de ${playerText(current.regular)}.`));
      request = () => ({ kind: 'libero', playerId: null });
      return;
    }
    const outgoing = court.filter(entry => libero ? entry.row === 'back' : entry.player === entry.regular);
    const incoming = state.teams[side].players.filter(player => libero ? player.role === 'LIBERO'
      : player.role !== 'LIBERO' && !rotation.lineup.slots.includes(player.id));
    if (!incoming.length) {
      choices.append(node('p', libero ? 'Aucun libéro inscrit.' : 'Aucun remplaçant disponible.'));
      submit.disabled = true;
      return;
    }
    const preferred = outgoing.find(item => item.player.role.startsWith('MIDDLE_')) || outgoing[0];
    const out = select(outgoing.map(item => [item.post, `Poste ${item.post} · ${playerText(item.player)}`]),
      libero ? preferred.post : outgoing[0].post, 'Joueur sortant');
    const replacement = select(incoming.map(p => [p.id, playerText(p)]), incoming[0].id, 'Joueur entrant');
    choices.append(field('Sortie', out), field('Entrée', replacement));
    choices.append(node('p', libero ? 'Le titulaire conserve sa place dans l’ordre de rotation.'
      : `${rotation.changes.length} / ${state.rules.maxChanges} remplacements effectués dans ce set.`));
    request = () => ({ kind: kind.value, playerId: replacement.value, post: Number(out.value) });
  }
  teamSelect.onchange = kind.onchange = refresh;
  refresh();
}

export function confirmReturn(message, apply) {
  openPanel('Retour du titulaire', 'Confirmer le point et la sortie', apply);
  body.append(node('p', message));
}

