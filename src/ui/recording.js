import { conflictMessage } from '../core/continuity.js';
import { isAutomatic } from '../core/field-sources.js';
import { techniques } from '../../data/techniques.js';
import { allowsRecipient } from '../core/action-draft.js';
import { roles } from '../../data/demo.js';
import { ActionDefinitions, definitions, detailKeys, fieldLabels, choicesFor, qualityNumber, attackOrigins, blockSizes, requiredTargetSide } from '../../data/action-definitions.js';
import { summarizeActions } from '../stats/observations.js';
import { isOpponentAttack } from '../core/events.js';
import { courtFor, sides } from '../core/match.js';
import { posts, rotationName } from '../core/rotation.js';
import { attackLabels, observedText } from './defense.js';
import { body, modal, node, openPanel, field, input, select, button } from './dialog.js';

export const eventLabels = Object.fromEntries(definitions.map(def => [def.id, def.label]));
export const causeLabels = {
  ACE: 'Ace', SERVICE_FAULT: 'Faute de service', ATTACK: 'Attaque gagnante', BLOCK: 'Contre gagnant',
  ATTACK_FAULT: 'Faute d’attaque', BLOCK_FAULT: 'Faute de contre', OTHER_FAULT: 'Autre faute', OTHER: 'Autre',
};
const typeLabels = { ...attackLabels, ...attackOrigins };
const optional = (keys, labels) => [['', 'Non renseigné'], ...keys.map(key => [key, labels[key]])];

function eventTitle(event) {
  if (event.teamFault) return 'Faute d’équipe';
  if (event.blockerIds) return event.blockerCount ? 'Contre ' + blockSizes[event.blockerCount].toLowerCase() : 'Contre · liste non confirmée';
  if (isOpponentAttack(event) && event.attackType) return attackLabels[event.attackType];
  return eventLabels[event.actionType] + (event.teamId === 'away' ? ' adverse' : '');
}

function observations(event, teams) {
  const pos = event.observedPosition;
  const def = ActionDefinitions[event.actionType];
  const number = id => 'n° ' + teams[event.teamId].players.find(p => p.id === id)?.number;
  const auto = key => event.fieldSources?.[key] === 'DERIVED' ? ' (déduit)' : isAutomatic(event.fieldSources?.[key]) ? ' (auto)' : '';
  return [
    event.technique && techniques[event.actionType][event.technique] + auto('technique'),
    event.recipientId && 'Vers ' + number(event.recipientId),
    event.blockerIds?.map(number).join(' + '),
    event.blockTouchId && 'Contact ' + number(event.blockTouchId),
    ...detailKeys.map(key => event[key] && fieldLabels[key] + ' · ' + def.options[key][event[key]]),
    event.teamId === 'home' && typeLabels[event.attackType],
    event.quality && 'Qualité ' + qualityNumber(event.quality) + ' · ' + def.qualities[event.quality] + auto('quality'),
    event.outcome && 'Résultat · ' + def.outcomes[event.outcome] + auto('outcome'),
    event.targetOut && 'Hors terrain',
    event.originZone && 'Départ Z' + event.originZone, event.targetZone && 'Cible Z' + event.targetZone + (event.targetSide === 'away' ? ' adverse' : event.targetSide ? ' chez nous' : ''),
    pos && 'X ' + pos.x + ' m · Y ' + pos.y + ' m', observedText(event, teams.home),
  ].filter(Boolean);
}

export function renderHistory(list, state, edit) {
  list.replaceChildren();
  for (const event of state.set.events) {
    const row = node('li');
    const editButton = button('', () => edit(event));
    const opponent = event.teamId === 'away';
    const member = state.teams[event.teamId].players.find(p => p.id === event.playerId);
    const badge = node('b', member?.number ?? (opponent ? '↘' : event.blockerIds ? 'C' : event.teamFault ? 'Éq.' : '?'), opponent ? 'opponent' : '');
    if (member && !opponent) {
      badge.style.backgroundColor = roles[member.role].color;
      badge.style.color = roles[member.role].ink || 'white';
    }
    const title = eventTitle(event);
    const details = node('div', title);
    const info = observations(event, state.teams);
    const warning = conflictMessage(event, state.set.events[event.sequenceIndex + 1]);
    if (warning) {
      row.classList.add('inconsistent');
      info.unshift('À vérifier · ' + warning);
    }
    if (member) info.unshift(member.name);
    if (!info.length && !event.teamFault) info.push(opponent ? 'Adversaire' : 'Joueur inconnu');
    details.append(node('small', info.join(' · ')));
    const index = event.sequenceIndex + 1;
    editButton.title = 'Corriger ou supprimer · ' + title + ' · ' + info.join(' · ');
    editButton.setAttribute('aria-label', 'Modifier ' + index + ' · ' + title + ' · ' + info.join(' · '));
    editButton.append(badge, details, node('span', String(index).padStart(2, '0')));
    row.append(editButton);
    list.append(row);
  }
  list.scrollTop = list.scrollHeight;
}

/** Advanced correction only. Normal entry stays on the court. */
export function openEvent(state, initial, save, remove) {

  const grid = node('div', '', 'event-grid');
  function choice(name, label, options, value) {
    const element = select(options, value ?? '', label);
    element.id = 'event-' + name;
    grid.append(field(label, element));
    return element;
  }
  const team = choice('team', 'Équipe', sides.map(side => [side, state.teams[side].name]), initial.teamId);
  const player = choice('player', 'Joueur observé', []);
  const action = choice('action', 'Action', Object.entries(eventLabels), initial.actionType);
  const attack = choice('attack', 'Type d’attaque', []);
  const extras = Object.fromEntries(detailKeys.map(key => [key, choice(key, fieldLabels[key], [])]));
  const participants = node('fieldset', '', 'block-list');
  const complete = input('', 'Liste complète', 'checkbox');
  const touch = choice('block-touch', 'Contact réel au contre', []);
  const teamFault = input('', 'Faute d’équipe', 'checkbox');
  grid.append(participants, field('Liste complète', complete), field('Faute d’équipe', teamFault));
  const technique = choice('technique', 'Technique', []);
  const recipient = choice('recipient', 'Destinataire', []);
  const grade = choice('quality', 'Qualité', []);
  const result = choice('outcome', 'Résultat du geste', []);
  const zones = [['', 'Inconnue'], ...posts.map(post => [post, 'Zone ' + post])];
  const origin = choice('origin', 'Zone de départ', zones, initial.originZone);
  const target = choice('target', 'Zone visée', [...zones, ['out', 'Hors terrain']], initial.targetOut ? 'out' : initial.targetZone);
  const targetSide = choice('target-side', 'Camp de destination', [
    ['', 'Inconnu'], ['home', 'Notre camp'], ['away', 'Camp adverse'],
  ], initial.targetSide);
  const landing = choice('landing', 'Chute réelle', zones, initial.landingZone);
  const touched = choice('touch', 'Touché par', [], '');
  const playerOptions = side => [['', 'Non identifié'], ...courtFor(state, side).map(({ player: p }) =>
    [p.id, 'N° ' + p.number + ' · ' + p.name])];
  function fill(element, options, current) {
    element.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
    element.value = current ?? '';
  }
  fill(touched, playerOptions('home'), initial.touchedBy);
  function refreshFields(first = false) {
    const code = action.value;
    const def = ActionDefinitions[code];
    const currentTechniques = { ...def.techniques };
    if (first && def.legacyTechniques[initial.technique]) currentTechniques[initial.technique] = def.legacyTechniques[initial.technique];
    fill(technique, optional(Object.keys(currentTechniques), currentTechniques), first ? initial.technique : null);
    for (const [key, element] of Object.entries(extras)) {
      const options = choicesFor(code, key, team.value);
      element.parentElement.hidden = !Object.keys(options).length;
      fill(element, optional(Object.keys(options), options), first ? initial[key] : null);
    }
    const origins = { ...choicesFor(code, 'attackType', team.value) };
    if (first && code === 'ATTACK' && initial.attackType) origins[initial.attackType] = typeLabels[initial.attackType];
    fill(attack, optional(Object.keys(origins), origins), first ? initial.attackType : null);
    const targetCamp = requiredTargetSide(code, team.value);
    for (const option of targetSide.options) {
      option.disabled = Boolean(option.value && targetCamp && targetCamp !== option.value);
    }
    if (!first && targetCamp && targetSide.value !== targetCamp) targetSide.value = '';
    const blocking = def.validation.actor === 'participants';
    participants.hidden = complete.parentElement.hidden = touch.parentElement.hidden = !blocking;
    complete.checked = Boolean(first && initial.blockersComplete);
    teamFault.parentElement.hidden = code !== 'FAULT';
    teamFault.checked = Boolean(first && initial.teamFault);
    participants.replaceChildren(node('legend', 'Participants au contre'));
    if (blocking) {
      for (const { player: member } of courtFor(state, team.value)) {
        const checkbox = input(member.id, member.name, 'checkbox');
        checkbox.checked = Boolean(first && initial.blockerIds?.includes(member.id));
        checkbox.onchange = () => { complete.checked = false; };
        participants.append(field('N° ' + member.number, checkbox));
      }
    }
    fill(touch, playerOptions(team.value), first ? initial.blockTouchId : null);
    player.parentElement.hidden = blocking && !(first && initial.playerId);
    if (player.parentElement.hidden) player.value = '';
    technique.parentElement.hidden = !Object.keys(techniques[code]).length;
    recipient.parentElement.hidden = !allowsRecipient(code);
    fill(recipient, playerOptions(team.value), first ? initial.recipientId : null);
    attack.parentElement.hidden = code !== 'ATTACK';
    landing.parentElement.hidden = touched.parentElement.hidden = !isOpponentAttack({ actionType: code, teamId: team.value });
    fill(grade, [['', 'Non renseignée'], ...Object.entries(def.qualities).map(([key, text]) => [key, qualityNumber(key) + ' · ' + text])], first ? initial.quality : null);
    fill(result, optional(Object.keys(def.outcomes), def.outcomes), first ? initial.outcome : null);
    grade.disabled = !Object.keys(def.qualities).length;
    result.disabled = !Object.keys(def.outcomes).length;
  }
  team.onchange = () => {
    fill(player, playerOptions(team.value));
    refreshFields();
  };
  action.onchange = () => refreshFields();
  fill(player, playerOptions(team.value), initial.playerId);
  refreshFields(true);
  const more = node('details');
  more.append(node('summary', 'Position observée en mètres'));
  const coordinates = node('div', '', 'event-grid');
  function coordinate(axis) {
    const label = axis.toUpperCase() + ' · 0 à 9 m';
    const element = input(initial.observedPosition?.[axis] ?? '', label, 'number');
    element.id = 'event-' + axis;
    element.min = 0;
    element.max = 9;
    element.step = 'any';
    coordinates.append(field(label, element));
    return element;
  }
  const x = coordinate('x');
  const y = coordinate('y');
  more.open = Boolean(initial.observedPosition);
  more.append(coordinates, node('p', 'X depuis la gauche de l’écran, Y depuis le filet. Laissez les deux champs vides si la position est inconnue.'));
  openPanel('Corriger l’action ' + (initial.sequenceIndex + 1), 'Enregistrer', () => {
    const fields = {
      fieldSources: initial.fieldSources ?? {},
      teamId: team.value, playerId: player.value || null, actionType: action.value,
      technique: technique.value || null, recipientId: recipient.value || null,
      quality: grade.value || null, outcome: result.value || null,
      originZone: Number(origin.value) || null, targetZone: Number(target.value) || null,
      targetOut: target.value === 'out' ? true : null,
      originSide: origin.value && (initial.originSide || String(initial.originZone) !== origin.value) ? team.value : null, targetSide: target.value ? targetSide.value || null : null,
      observedPosition: !x.value && !y.value ? null : { x: x.valueAsNumber, y: y.valueAsNumber },
      attackType: action.value === 'ATTACK' ? attack.value || null :
        action.value === 'FREE_BALL' && initial.actionType === action.value ? initial.attackType : null,
    };
    for (const [key, element] of Object.entries(extras)) fields[key] = element.value || null;
    fields.teamFault = fields.actionType === 'FAULT' && teamFault.checked ? true : null;
    if (fields.teamFault) fields.playerId = null;
    if (fields.actionType === 'BLOCK') {
      const ids = [...participants.querySelectorAll('input:checked')].map(item => item.value);
      if (ids.length) fields.playerId = null;
      fields.blockerIds = ids.length ? ids : null;
      fields.blockersComplete = complete.checked || null;
      fields.blockTouchId = touch.value || null;
    }
    if (isOpponentAttack(fields)) {
      fields.landingZone = Number(landing.value) || null;
      if (touched.value !== (initial.touchedBy ?? '')) fields.touchedBy = touched.value || null;
    }
    save(fields);
  });
  body.append(grid, more);
  const erase = button('Supprimer l’action', () => { remove(); modal.close(); });
  erase.id = 'remove-event';
  body.append(erase);
}

/** Frequencies use the observed values only, never the number of ungraded actions. */
function actionBreakdown(team, teamId, stats) {
  const panel = node('details', '', 'action-breakdown');
  panel.append(node('summary', 'Répartition des gestes · ' + team.name));
  const table = node('table');
  const head = table.createTHead().insertRow();
  for (const title of ['Geste', 'Total', 'Observations renseignées']) head.append(node('th', title));
  const rows = table.createTBody();
  for (const def of definitions) {
    const counts = stats.byAction[def.id];
    if (!counts) continue;
    const row = rows.insertRow();
    const label = node('th', def.label);
    label.scope = 'row';
    row.append(label, node('td', counts.total));
    const cell = row.insertCell();
    const distribution = (key, frequencies, labels) => {
      const parts = Object.entries(frequencies).map(([code, n]) => (labels[code] ?? code) + ' × ' + n);
      if (!parts.length) return;
      const line = node('p');
      line.append(node('strong', def.labels[key]), ' · ' + parts.join(' / '));
      cell.append(line);
    };
    distribution('technique', counts.techniques, techniques[def.id]);
    const grades = Object.fromEntries(Object.entries(def.qualities).map(([code, text]) =>
      [qualityNumber(code), qualityNumber(code) + ' ' + text]));
    distribution('quality', counts.qualities, grades);
    distribution('outcome', counts.outcomes, def.outcomes);
    for (const [field, frequencies] of Object.entries(counts.details)) {
      const labels = field === 'blockerCount' ? blockSizes :
        field === 'attackType' ? typeLabels : choicesFor(def.id, field, teamId);
      distribution(field, frequencies, labels);
    }
    if (!cell.hasChildNodes()) cell.textContent = '—';
  }
  panel.append(table);
  return panel;
}

export function openJournal(session, reopen) {
  openPanel(reopen ? 'Journal des points' : 'Consultation du match', '', null);
  body.append(node('h3', 'Gestes enregistrés · match'));
  for (const side of sides) {
    const stats = summarizeActions(session.current, side);
    const count = (n, label) => n + ' ' + label + (n > 1 ? 's' : '');
    body.append(node('p', session.current.teams[side].name + ' · ' + count(stats.gestures, 'geste') + ' · ' +
      count(stats.faults, 'faute') + ' · ' + count(stats.blockParticipations, 'participation') + ' au contre · ' +
      count(stats.blockContacts, 'contact') + ' au contre'));
    if (stats.gestures) body.append(actionBreakdown(session.current.teams[side], side, stats));
  }
  if (!reopen) {
    const { teams, set } = session.current;
    for (const side of sides) {
      body.append(node('h3', teams[side].name), node('p', courtFor(session.current, side)
        .map(({ post, player }) => 'P' + post + ' · N° ' + player.number + ' ' + player.name).join(' / ')));
    }
    body.append(node('h3', 'Set ' + set.number + ' · ' + set.score.home + ' – ' + set.score.away));
    if (set.events.length) body.append(node('strong', 'Échange en cours'));
    for (const event of set.events) {
      const member = teams[event.teamId].players.find(p => p.id === event.playerId);
      body.append(node('p', [eventTitle(event), member?.name, ...observations(event, teams),
        conflictMessage(event, set.events[event.sequenceIndex + 1])].filter(Boolean).join(' · ')));
    }
  }
  const list = node('ol', '', 'point-log');
  const points = session.previous.filter(event => event.type === 'point').reverse();
  if (!points.length) body.append(node('p', 'Aucun point validé.'));
  if (reopen && session.previous.at(-1)?.type === 'point') {
    body.append(button('Rouvrir le dernier échange', () => { modal.close(); reopen(); }));
  } else if (reopen && points.length) body.append(node('p', 'Pour rouvrir le dernier point, annulez les saisies qui le suivent.'));
  for (const { after } of points) {
    const item = node('li');
    const { score, number, rallies } = after.set;
    const rally = rallies.at(-1);
    const { teams } = after;
    const time = new Date(rally.endedAt).toLocaleTimeString('fr-FR');
    const rotation = rotationName(teams.home, after.set.rotations.home);
    item.append(node('strong', 'Set ' + number + ' · ' + score.home + ' – ' + score.away + ' · ' + teams[rally.winner].name),
      node('p', [time, causeLabels[rally.endCause]].filter(Boolean).join(' · ')),
      node('p', 'Service · ' + teams[rally.serving].name + ' → ' + teams[after.set.serving].name +
        ' · ' + (rally.rotationNames.home || '—') + ' → ' + (rotation || '—')));
    if (!rally.events.length) item.append(node('p', 'Aucune action renseignée.'));
    for (const event of rally.events) {
      const member = teams[event.teamId].players.find(p => p.id === event.playerId);
      item.append(node('p', [event.sequenceIndex + 1 + '. ' + eventTitle(event),
        member && 'N° ' + member.number + ' ' + member.name, ...observations(event, teams),
        conflictMessage(event, rally.events[event.sequenceIndex + 1])].filter(Boolean).join(' · ')));
    }
    list.append(item);
  }
  body.append(list);
}
