import { conflictMessage } from '../core/continuity.js';
import { resultInput } from '../core/results.js';
import { changeCorrectionType, correctionDraft, correctionPatch } from '../core/quick-edit.js';
import { anticipateNext, prepareDraft, presets } from '../core/presets.js';
import { initPresetsPage } from './presets.js';
import { ActionDefinitions, fieldsFor } from '../../data/action-definitions.js';
import { acceptActor, afterSelection, autoSaveEnabled, nextDraft, refreshSelection, autoRecord, clearField, firstField, forManualSave, hasInput, inputDigit, moveField, pointDecision, selectField } from '../core/assistance.js';
import { displayKey, preferences } from '../core/shortcuts.js';
import { askDraft, initKeyboardHelp, listenForCommands } from './keyboard.js';
import { actions, demo, positions, roles } from '../../data/demo.js';
import { undo } from '../core/rally.js';
import { correctEvent, courtFor, createMatch, LiberoReturnRequired, logEvent, removeEvent, reopenLastRally, setEndCause, sides, validatePoint } from '../core/match.js';
import { getPlayer, rotationName } from '../core/rotation.js';
import { actionCodes, isOpponentAttack, skipSuggestion, suggestNext } from '../core/events.js';
import { createDraft, draftInput, suggestedActor, readyToRecord, restoreDraft, toggleCollective, confirmBlockers } from '../core/action-draft.js';
import { initConsole } from './console.js';
import { formationRef } from '../tactics/revision.js';
import { eventLabels, openEvent, openJournal, renderHistory } from './recording.js';
import { confirmReturn as confirmReturnDialog, openChanges, openLineups, openSetup } from './match-controls.js';
import { adaptExamples, formation } from '../tactics/serve-receive.js';
import { describeDuties, initDefense } from './defense.js';
import { createLibrary } from './library.js';
import { loadExamples, loadDefenseExamples } from '../storage/tactics.js';
import { hintText, initEditor } from './tactics-editor.js';
import { initCourtInput } from './court-input.js';
import { drawCourt } from './court.js';
import { icon } from './icons.js';

const byId = (id) => document.getElementById(id);
const announce = (message) => { byId('status').textContent = message; };
let markers = [];
let players = [];
let session = createMatch(demo);
let noticeTimer;
function notify(message) {
  const notice = byId('notice');
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 4000);
}
let presetConfig = presets();
function presetContext() {
  const { set, teams } = session.current;
  const players = courtFor(session.current, 'home').map(({ player, post }) => ({ ...player, post }));
  return { set, players, teamName: teams.home.name, roster: teams.home.players };
}
const prepare = draft => prepareDraft(draft, presetConfig, presetContext());
const suggestedDraft = () => nextDraft(presetConfig, presetContext());
let quickEdit = null;
const lastEvent = () => session.current.set.events.at(-1);
const keepObservations = () => hasInput(draft) || ['technique', 'quality', 'outcome'].some(k => draft.fieldSources?.[k] === 'MANUAL');
const startField = () => firstField(draft, settings.profile, suggestion(), settings.skipFilled);
const settings = preferences();
let draft = suggestedDraft();
let keyboardField;
const suggestion = () => quickEdit ? null : Object.hasOwn(draft, 'suggestedActorId') ?
  players.find(player => player.id === draft.suggestedActorId) ?? null : suggestedActor(draft, players, session.current.set);
const focusConsole = () => byId('console').focus({ preventScroll: true });
let displayedPlan = {};
let pointLockUntil = 0;
let resultLockUntil = 0;
let phase = 'rotation';
let book = null;
let examples = null;
let defenseBook = null;
let defenseDefaults = null;
let initialBooks = {};
let adaptedLineup;
const library = createLibrary({
  capture() {
    const toggles = Object.fromEntries(['show-zones', 'show-paths', 'defense-zones'].map(id =>
      [id, byId(id).getAttribute('aria-pressed') === 'true']));
    return { session, reception: book, defense: defenseBook,
      view: { phase, draft, keyboardField, ...(quickEdit ? { quickEdit } : {}), toggles, playerKeys: byId('player-keys').checked, overrides: defenseUI.snapshot() } };
  },
  restore: restoreMatch,
  reset: () => restoreMatch(createMatch(demo), initialBooks),
  create: () => openSetup(createMatch(demo), next => {
    restoreMatch(next, initialBooks);
    library.save({ start: true });
    location.hash = '#match';
  }),
  notify,
});
function saveView() { library.save({ viewOnly: true }); }
const defenseUI = initDefense(() => { renderCourt(); renderSelection(); saveView(); });
const courtInput = initCourtInput(byId('court'), {
  update: updateDraft, notify, announce, out: byId('out'), erase: byId('erase-position'),
});
new ResizeObserver(courtInput.paint).observe(byId('court'));
byId('player-keys').onchange = () => { renderCourt(); renderSelection(); saveView(); };
const consoleUI = initConsole({
  notify, settings, opponent: recordOpponent, update: updateDraft, select: chooseDraft, cancel: clearSelection, save: saveDraft, submitResult,
  changeCause(value) {
    session = setEndCause(session, value);
    renderSelection();
    renderRally();
    library.save();
  },
});
function currentExamples() {
  const { teams, set } = session.current;
  const starters = set.rotations.home.lineup.starters.map(id => getPlayer(teams.home, id).role);
  return adaptExamples(examples, starters);
}


document.querySelectorAll('[data-icon]').forEach((node) => node.append(icon(node.dataset.icon)));
function renderMatch() {
  const state = session.current;
  const { set, teams, setsWon, winner } = state;
  if (book?.kind === 'example' && examples && adaptedLineup !== set.rotations.home.lineup.starters) book = currentExamples();
  adaptedLineup = set.rotations.home.lineup.starters;
  byId('set').textContent = 'Set ' + set.number;
  byId('sets').textContent = setsWon.home + ' – ' + setsWon.away;
  byId('journal').setAttribute('aria-label', `Set ${set.number}, ${setsWon.home} sets à ${setsWon.away}. Journal des points`);
  for (const side of sides) {
    const name = byId(`${side}-team`);
    name.textContent = name.title = teams[side].name;
    const status = byId(`${side}-status`);
    const serving = !set.winner && set.serving === side;
    status.classList.toggle('serving', serving);
    status.replaceChildren();
    if (serving) status.append(icon('ball'), 'Service · n° ' + courtFor(state, side)[0].player.number);
    else if (set.winner === side) status.textContent = winner ? 'Match gagné' : 'Set gagné';
    else status.textContent = side === 'home' ? 'Notre équipe' : 'Adversaire';
  }
  renderCourt();
  const label = rotationName(teams.home, set.rotations.home);
  byId('rotation-name').textContent = label || '—';
  byId('rotation-name').title = label ? 'Poste du passeur' : 'Aucun passeur unique dans la composition';
  byId('setup').textContent = winner ? 'Nouveau match' : set.winner ? 'Set suivant' : 'Composition';
  byId('setup').classList.toggle('primary', Boolean(set.winner));
  for (const item of [...actionButtons, byId('won'), byId('lost')]) item.disabled = Boolean(set.winner);
  renderSelection();
  renderRally();
}

function renderCourt() {
  const home = courtFor(session.current, 'home');
  const receiving = phase === 'reception';
  const tactical = receiving || phase === 'attack';
  const svg = byId('court');
  const options = {};
  const alignment = byId('alignment');
  alignment.textContent = '';
  alignment.classList.remove('warning');
  const preview = isOpponentAttack(draft) ? draft.attackType : undefined;
  let tacticalView = defenseUI.show(phase === 'defense', session.current, home, defenseBook, options, preview);
  byId('tactical-bar').hidden = !tactical;
  if (tactical && book) {
    try {
      tacticalView = formation(home, phase, book);
      const { hints, zones, setterTarget } = tacticalView;
      const label = book.kind === 'example' ? 'Exemple modifiable' : 'Plan personnalisé';
      alignment.textContent = label;
      if (receiving) {
        if (byId('show-zones').getAttribute('aria-pressed') === 'true') options.zones = zones;
        if (byId('show-paths').getAttribute('aria-pressed') === 'true') options.arrows = tacticalView.players;
        options.target = setterTarget;
        alignment.textContent = label + ' · ' + hintText(hints);
        alignment.classList.toggle('warning', hints.length > 0);
      }
    } catch (error) {
      alignment.textContent = error.message;
    }
  } else if (tactical) alignment.textContent = 'Plan indisponible · Vue par postes';
  byId('show-zones').hidden = byId('show-paths').hidden = !receiving || !tacticalView;
  displayedPlan = formationRef(phase, tacticalView, phase === 'defense' ? defenseBook : book);
  players = [4, 3, 2, 5, 6, 1].map(post => {
    if (tacticalView) return tacticalView.players.find(p => p.post === post);
    const { player, row } = home[post - 1];
    return { ...player, post, row, position: positions[post] };
  });
  if (byId('player-keys').checked) options.keys = players.map(player => displayKey(settings.bindings['digit:' + player.post][0]));
  markers = drawCourt(svg, players, roles, options);
  markers.forEach(bindMarker);
  svg.setAttribute('aria-label', 'Terrain de volleyball, adversaire en haut, notre équipe en bas');
}

for (const id of ['show-zones', 'show-paths']) {
  const button = byId(id);
  button.onclick = () => {
    button.setAttribute('aria-pressed', button.getAttribute('aria-pressed') !== 'true');
    renderCourt();
    renderSelection();
    saveView();
  };
}

const actionButtons = actions.map(({ id, label, shortcut: key }) => {
  const button = document.createElement('button');
  const shortcut = document.createElement('kbd');
  shortcut.textContent = key;
  shortcut.setAttribute('aria-hidden', 'true');
  button.setAttribute('aria-keyshortcuts', key);
  button.append(icon(id), label, shortcut);
  button.dataset.action = actionCodes[id];
  button.addEventListener('click', () => selectAction(actionCodes[id]));
  byId('actions').append(button);
  return button;
});

function renderSelection() {
  const hint = suggestion();
  keyboardField ??= startField();
  courtInput.render(draft, players, markers, hint, session.current.set.winner);
  for (const button of actionButtons) {
    const type = button.dataset.action;
    const keys = settings.bindings[type];
    button.querySelector('kbd').textContent = displayKey(keys[0]);
    button.setAttribute('aria-keyshortcuts', keys.join(' '));
    button.setAttribute('aria-pressed', draft.teamId === 'home' && draft.actionType === type);
  }
  for (const name of ['won', 'lost', 'undo', 'record', 'quick-edit']) {
    const keys = settings.bindings[name === 'quick-edit' ? 'quickEdit' : name];
    byId(name).setAttribute('aria-keyshortcuts', keys.join(' '));
    byId(name).title = keys.map(displayKey).join(' / ');
  }
  for (const button of document.querySelectorAll('[data-attack]')) {
    const keys = settings.bindings['away:' + button.dataset.attack];
    if (keys) {
      button.title = keys.map(displayKey).join(' / ');
      button.setAttribute('aria-keyshortcuts', keys.join(' '));
    }
  }
  byId('skip').hidden = Boolean(quickEdit) || !draft.actionType || Boolean(session.current.set.winner);
  const awaiting = !draft.actionType && anticipateNext(session.current.set, presetConfig) && suggestNext(session.current.set).state === 'OPPONENT_ATTACK';
  const accelerated = !quickEdit && draft.teamId === 'home' && draft.actionType === 'SET' &&
    autoSaveEnabled(settings, presetConfig.general.SET);
  consoleUI.render(draft, players, session.current.set, hint, keyboardField, awaiting, Boolean(quickEdit), accelerated);
}

function showSelection(selection, observed = false) {
  if (observed) resultLockUntil = 0;
  const previous = draft;
  const priorField = keyboardField;
  const next = quickEdit ? selection : refreshSelection(previous, selection, settings, presetConfig, presetContext());
  draft = next.draft;
  keyboardField = next.field;
  const secondary = fieldsFor(draft.actionType, draft.teamId).secondary;
  if (secondary.includes(keyboardField) || (keyboardField === 'outcome' && draft.teamId === 'home' && !quickEdit)) consoleUI.showDetails(true);
  else if (secondary.includes(priorField)) consoleUI.showDetails(false);
  if (isOpponentAttack(previous) && previous.attackType !== draft.attackType) renderCourt();
  if (!quickEdit && observed && autoRecord(previous, draft, settings, presetConfig.general[draft.actionType])) {
    if (saveDraft()) return;
  }
  renderSelection();
  const current = document.querySelector('#gesture-details:not([hidden]) .current-field, #draft-body .current-field');
  if (current) {
    const parent = current.closest('#gesture-details, #draft-body');
    const box = current.getBoundingClientRect();
    const bounds = parent.getBoundingClientRect();
    if (box.top < bounds.top || box.bottom > bounds.bottom) parent.scrollTop += box.top - bounds.top - 24;
  }
  focusConsole();
  library.save();
}

function updateDraft(next, source) {
  if (!source && next.actorId && next.actorId !== draft.actorId) source = 'actor';
  // A click can address a different field from the current numeric cursor.
  if (source && source !== 'blockTouchId' && source !== 'observedPosition') {
    showSelection(afterSelection(next, source, settings), true);
  } else {
    showSelection({ draft: next, field: next.activeField }, true);
  }
}

function replaceDraft(next) {
  resultLockUntil = 0;
  consoleUI.close();
  draft = prepare(next);
  if (draft.actionType === 'SET' && draft.suggestedActorId && autoSaveEnabled(settings, presetConfig.general.SET)) {
    draft = selectField(draft, 'recipient').draft;
  }
  keyboardField = undefined;
  if (isOpponentAttack(draft)) displayPhase('defense');
  renderCourt();
  renderSelection();
  focusConsole();
  byId('notice').hidden = true;
  if (draft.actionType) library.save();
  else saveView();
}

function protectDraft(proceed) {
  if (!hasInput(draft)) return proceed();
  const manual = forManualSave(draft, suggestion());
  const valid = readyToRecord(manual);
  askDraft({
    title: 'Geste en cours · ' + eventLabels[draft.actionType],
    message: valid ? 'Que faire de cette saisie avant de continuer ?' : 'Le geste est incomplet. Vous pouvez revenir le compléter.',
    saveLabel: manual === draft ? 'Enregistrer et continuer' : 'Enregistrer avec le n° ' + suggestion().number + ' et continuer', save: valid ? () => { if (saveDraft()) proceed(); } : null,
    discardLabel: 'Abandonner ce geste et continuer', discard: proceed,
  });
}

function chooseDraft(next) {
  if (session.current.set.winner) return;
  if (next.actionType === draft.actionType && next.teamId === draft.teamId && next.attackType === draft.attackType) {
    consoleUI.close();
    renderSelection();
    focusConsole();
    return;
  }
  protectDraft(() => replaceDraft(next));
}

function selectAction(type) {
  if (quickEdit) {
    if (lastEvent().teamId !== 'home') return;
    if (type !== draft.actionType) {
      draft = type === lastEvent().actionType ? correctionDraft(lastEvent()) : changeCorrectionType(lastEvent(), type);
    }
    consoleUI.close();
    showSelection({ draft, field: draft.activeField });
    return;
  }
  if (draft.teamId === 'home' && draft.actionType === type) {
    draft = { ...draft, fieldSources: { ...draft.fieldSources, actionType: 'MANUAL' } };
    const field = startField();
    consoleUI.close();
    showSelection(selectField(draft, field));
    return;
  }
  chooseDraft(createDraft(type));
}

function recordOpponent(type) {
  if (session.current.set.winner) return;
  protectDraft(() => {
    const previous = draft;
    const oldPhase = phase;
    try {
      draft = createDraft('ATTACK', 'away', type);
      displayPhase('defense');
      renderCourt();
      const next = logEvent(session, { ...draftInput(draft), ...displayedPlan });
      changeRally(next, 'Attaque adverse enregistrée. Sélectionnez le défenseur ou passez au contre.');
      focusConsole();
    } catch (issue) {
      draft = previous;
      displayPhase(oldPhase);
      renderCourt();
      renderSelection();
      notify(issue.message);
    }
  });
}

function saveDraft() {
  if (session.current.set.winner) return false;
  if (quickEdit) return finishCorrection(true);
  const manual = forManualSave(draft, suggestion());
  if (!readyToRecord(manual)) {
    notify('Choisissez le joueur observé ou confirmez le joueur proposé.');
    return false;
  }
  try {
    recordGesture(draftInput(manual));
    return true;
  } catch (error) { notify(error.message); return false; }
}

function recordGesture(event) {
  const next = logEvent(session, { ...event, ...displayedPlan });
  changeRally(next, eventLabels[event.actionType] + ' · Action enregistrée.');
  focusConsole();
}

function submitResult(key, expectedDraft = draft) {
  const now = performance.now();
  if (expectedDraft !== draft || quickEdit || session.current.set.winner || now < pointLockUntil ||
      !byId('extra-options').hidden || document.querySelector('dialog[open]')) return;
  // The next gesture can put a different command under the same finger.
  if (now < resultLockUntil) return;
  if (draft.teamId !== 'home' || !ActionDefinitions[draft.actionType]?.quickResults[key]) return;
  try {
    const result = resultInput(forManualSave(draft, suggestion()), key);
    if (result.winner) return scorePoint(result.winner, result.event);
    recordGesture(result.event);
    resultLockUntil = now + 350;
  } catch (issue) { notify(issue.message); }
}

function beginCorrection() {
  const event = lastEvent();
  if (!event || quickEdit) return;
  quickEdit = { eventId: event.eventId, draft, keyboardField };
  draft = correctionDraft(event);
  keyboardField = draft.activeField;
  consoleUI.close();
  renderMatch();
  focusConsole();
  saveView();
}

function finishCorrection(commit) {
  const event = lastEvent();
  if (event?.eventId !== quickEdit.eventId) return false;
  let next;
  try {
    if (commit) next = correctEvent(session, event.eventId, correctionPatch(event, draft));
  } catch (issue) { notify(issue.message); return false; }
  ({ draft, keyboardField } = quickEdit);
  quickEdit = null;
  consoleUI.close();
  if (commit) changeRally(next, 'Dernier geste corrigé.', keepObservations());
  else {
    renderMatch();
    saveView();
  }
  focusConsole();
  return true;
}
byId('quick-edit').onclick = beginCorrection;

function editEvent(event) {
  if (quickEdit) return;
  openEvent(session.current, event, fields => {
    changeRally(correctEvent(session, event.eventId, fields), 'Action corrigée.', keepObservations());
  }, () => changeRally(removeEvent(session, event.eventId), 'Action supprimée.', keepObservations()));
}

byId('skip').onclick = () => {
  chooseDraft(createDraft(skipSuggestion(draft.actionType)));
  announce('Suggestion ignorée. ' + byId('hint').textContent);
};

function bindMarker(marker, index) {
  const player = players[index];
  marker.setAttribute('aria-label', player.name + ', ' + marker.getAttribute('aria-label') + ', poste ' + player.post);
  if (player.responsibilities) marker.setAttribute('aria-label', marker.getAttribute('aria-label') + ', prévu · ' + describeDuties(player));
}

function renderRally() {
  const { events, score, winner } = session.current.set;
  byId('changes').disabled = Boolean(winner || events.length || session.current.set.endCause);
  byId('empty').textContent = winner ? (session.current.winner ? 'Match terminé' : 'Set terminé') : 'Aucune action pour cet échange.';
  byId('home-score').textContent = score.home;
  byId('away-score').textContent = score.away;
  byId('count').textContent = events.length;
  byId('quick-edit').hidden = !events.length || Boolean(quickEdit);
  byId('undo').disabled = Boolean(quickEdit) || session.previous.length === 0;
  byId('setup').disabled = byId('journal').disabled = Boolean(quickEdit);
  byId('history').inert = Boolean(quickEdit);
  for (const id of ['won', 'lost']) byId(id).disabled = Boolean(quickEdit || winner);
  if (quickEdit && draft.teamId === 'away') for (const item of actionButtons) item.disabled = true;
  byId('empty').hidden = events.length > 0;
  byId('reopen').hidden = session.previous.at(-1)?.type !== 'point';
  renderHistory(byId('history'), session.current, editEvent);
}

function clearSelection() {
  if (quickEdit) return finishCorrection(false);
  replaceDraft(createDraft());
}

function changeRally(next, message, keepDraft = false, restoreInput = null) {
  if (session === next) return;
  resultLockUntil = 0;
  const previousEvents = session.current.set.events;
  const replacing = session.current.teams !== next.current.teams;
  const start = replacing && session.previous.length > 0;
  if (replacing) defenseUI.reset();
  if (replacing) pointLockUntil = 0;
  session = next;
  consoleUI.close();
  if (restoreInput) {
    draft = restoreDraft(restoreInput.draft);
    keyboardField = restoreInput.keyboardField;
    const { secondary } = fieldsFor(draft.actionType, draft.teamId);
    if (secondary.includes(keyboardField) || keyboardField === 'outcome') consoleUI.showDetails(true);
  } else if (!keepDraft) {
    draft = suggestedDraft();
    keyboardField = undefined;
  } else {
    const priorHint = draft.suggestedActorId;
    draft = prepare(draft);
    if (priorHint && !draft.actorId && !draft.suggestedActorId) {
      draft = selectField(draft, 'actor').draft;
      keyboardField = 'actor';
    }
  }
  byId('notice').hidden = true;
  renderMatch();
  library.save({ start });
  const events = next.previous.at(-1)?.type === 'point' ? next.current.set.rallies.at(-1).events : next.current.set.events;
  const warning = events.findIndex((event, i) => {
    const issue = conflictMessage(event, events[i + 1]);
    return issue && (event.eventId !== previousEvents[i]?.eventId ||
      issue !== conflictMessage(previousEvents[i], previousEvents[i + 1]));
  });
  if (warning >= 0) notify('Geste ' + (warning + 1) + ' · ' + conflictMessage(events[warning], events[warning + 1]));
  announce(message);
}

function scorePoint(winner, resultEvent = null) {
  if (performance.now() < pointLockUntil || session.current.set.winner || byId('pending').open) return;
  const message = winner === 'home' ? 'Point gagné' : 'Point perdu';
  const command = { rallyId: session.current.set.rallyId, winner, tacticalVersion: displayedPlan.tacticalVersion };
  const inputBefore = { draft, keyboardField };
  const manual = forManualSave(draft, suggestion());
  function applyPoint(include, confirmReturn = false) {
    try {
      const finalEvent = include ? { ...(resultEvent ?? draftInput(manual)), ...displayedPlan } : null;
      const next = validatePoint(session, { ...command, finalEvent, confirmReturn, inputBefore: include ? inputBefore : null });
      if (next === session) return;
      pointLockUntil = performance.now() + 500;
      changeRally(next, message + '.');
      focusConsole();
    } catch (error) {
      if (error instanceof LiberoReturnRequired) confirmReturnDialog(error.message, () => applyPoint(include, true));
      else notify(error.message);
    }
  }
  if (resultEvent) return applyPoint(true);
  const decision = pointDecision(draft, settings.pointPolicy);
  if (decision === 'POINT' || decision === 'INCLUDE') return applyPoint(decision === 'INCLUDE');
  const complete = readyToRecord(manual);
  askDraft({ title: message + ' · ' + eventLabels[draft.actionType],
    message: complete ? 'Souhaitez-vous enregistrer ce geste avec le point ?' :
      'Geste incomplet. Revenez confirmer le joueur ou validez le point sans ce geste.',
    saveLabel: manual === draft ? 'Enregistrer le geste et le point' : 'Geste du n° ' + suggestion().number + ' et point', save: complete ? () => applyPoint(true) : null,
    discardLabel: 'Point seul · abandonner le brouillon', discard: () => applyPoint(false) });
}

function reopen() {
  const open = () => changeRally(reopenLastRally(session), 'Dernier échange rouvert.');
  if (!hasInput(draft)) return open();
  askDraft({ title: 'Rouvrir le dernier échange', message: 'Un geste est en préparation dans le nouvel échange.',
    discardLabel: 'Abandonner ce brouillon et rouvrir', discard: open });
}
byId('reopen').onclick = reopen;
byId('won').onclick = () => scorePoint('home');
byId('lost').onclick = () => scorePoint('away');
byId('undo').onclick = () => {
  const previous = session.previous.at(-1);
  if (!previous) return;
  const undoLast = () => {
    pointLockUntil = 0;
    changeRally(undo(session), 'Dernière saisie annulée.', hasInput(draft), previous.inputBefore);
  };
  if (hasInput(draft) && ['point', 'set', 'libero', 'substitution'].includes(previous.type)) {
    askDraft({ title: 'Annuler la transition précédente', message: 'La composition ou l’échange va changer.',
      discardLabel: 'Abandonner le brouillon et annuler', discard: () => { draft = createDraft(); undoLast(); } });
  } else undoLast();
};
function editLineup(open) {
  if (!hasInput(draft)) return open(session, changeRally);
  askDraft({ title: 'Geste en cours', message: 'Un changement de composition peut modifier les joueurs disponibles.',
    discardLabel: 'Abandonner le brouillon et continuer', discard: () => { clearSelection(); open(session, changeRally); } });
}
byId('setup').onclick = () => session.current.set.events.length ? openLineups(session, changeRally) : editLineup(openLineups);
byId('changes').onclick = () => editLineup(openChanges);
byId('journal').onclick = () => openJournal(session, reopen);

const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
function displayPhase(id) {
  for (const item of tabs) {
    item.setAttribute('aria-selected', item.id === id);
    item.tabIndex = item.id === id ? 0 : -1;
  }
  byId('arena').setAttribute('aria-labelledby', id);
  phase = id;
}
function restoreMatch(next, tactics, view = {}) {
  session = next;
  quickEdit = view.quickEdit ?? null;
  pointLockUntil = 0;
  resultLockUntil = 0;
  book = tactics.reception ?? (examples && currentExamples());
  defenseBook = tactics.defense ?? defenseDefaults;
  adaptedLineup = tactics.reception ? next.current.set.rotations.home.lineup.starters : null;
  defenseUI.restore(view.overrides);
  byId('player-keys').checked = view.playerKeys === true;
  consoleUI.close();
  draft = view.draft ? restoreDraft(view.draft) : (view.pendingAction ? createDraft(actionCodes[view.pendingAction]) : suggestedDraft());
  for (const id of ['show-zones', 'show-paths', 'defense-zones']) {
    byId(id).setAttribute('aria-pressed', view.toggles?.[id] ?? (id !== 'show-paths'));
  }
  const visible = draft.actionType && fieldsFor(draft.actionType, draft.teamId);
  const fields = visible ? [...visible.primary, ...visible.secondary, 'record',
    draft.actionType === 'BLOCK' ? 'blockers' : 'actor'] : [];
  keyboardField = fields.includes(view.keyboardField) ? view.keyboardField : undefined;
  if (visible && visible.secondary.includes(keyboardField)) consoleUI.showDetails(true);
  displayPhase(view.phase ?? 'rotation');
  renderMatch();
}

tabs.forEach((tab, index) => {
  tab.onclick = () => {
    displayPhase(tab.id);
    renderCourt();
    renderSelection();
    saveView();
    announce('Vue ' + tab.textContent + '.');
  };
  tab.onkeydown = (event) => {
    const targets = {
      ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length,
      Home: 0, End: tabs.length - 1,
    };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    const target = tabs[targets[event.key]];
    target.focus();
    target.click();
  };
});

function settingsChanged() {
  library.keyboardPreferences(settings).catch(() => notify('Réglages appliqués pour cette session seulement.'));
  if (keyboardField === 'record' || !keyboardField || !hasInput(draft)) keyboardField = undefined;
  if (settings.profile === 'EXPRESS' && !['actor', 'blockers'].includes(keyboardField)) {
    keyboardField = readyToRecord(draft) ? 'record' : undefined;
  }
  renderCourt();
  renderSelection();
  saveView();
}
const fullscreen = byId('fullscreen');
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    announce('Plein écran indisponible.');
  }
};
document.addEventListener('fullscreenchange', () => {
  const active = Boolean(document.fullscreenElement);
  fullscreen.replaceChildren(icon(active ? 'collapse' : 'expand'));
  fullscreen.title = active ? 'Quitter le plein écran' : 'Plein écran';
  fullscreen.setAttribute('aria-label', fullscreen.title);
});

listenForCommands(settings, courtInput.moveCursor, id => {
  if (id === 'quickEdit') return beginCorrection();
  if (quickEdit && (['undo', 'won', 'lost'].includes(id) || id.startsWith('away:'))) {
    notify('Validez ou annulez la correction en cours.');
    return;
  }
  if (id === 'undo') return byId('undo').click();
  if (id === 'exit') { byId('help').focus(); return; }
  if (session.current.set.winner) return false;
  if (Object.hasOwn(ActionDefinitions, id)) return selectAction(id);
  if (id.startsWith('away:')) return recordOpponent(id.slice(5));
  if (id.startsWith('result:')) return submitResult(id.slice(7));
  if (id === 'won' || id === 'lost') return byId(id).click();
  if (id === 'cancel') return clearSelection();
  if (!draft.actionType || !byId('extra-options').hidden) return false;
  try {
    if (id === 'record') { saveDraft(); return; }
    if (id === 'accept' && suggestion()) return updateDraft(acceptActor(draft, suggestion()), 'actor');
    if (id === 'complete' && draft.actionType === 'BLOCK') return updateDraft(confirmBlockers(draft));
    if (id === 'collective' && draft.actionType === 'FAULT') return updateDraft(toggleCollective(draft));
    if (id === 'details') {
      const field = fieldsFor(draft.actionType, draft.teamId).secondary[0];
      if (!field) return;
      if (!byId('gesture-details').hidden) {
        consoleUI.showDetails(false);
        return showSelection(selectField(draft, 'record'));
      }
      return showSelection(selectField(draft, field));
    }
    if (id === 'clear') return showSelection({ draft: clearField(draft, keyboardField), field: keyboardField });
    if (id === 'next' || id === 'previous') {
      const next = moveField(draft, keyboardField, settings.profile, id === 'next' ? 1 : -1);
      if (!next) return false;
      return showSelection(next);
    }
    if (id.startsWith('focus:')) {
      let field = id.slice(6);
      if (field === 'actor' && draft.actionType === 'BLOCK') field = 'blockers';
      const { primary, secondary } = fieldsFor(draft.actionType, draft.teamId);
      if (secondary.includes(field) || settings.profile === 'EXPRESS' && primary.includes(field)) consoleUI.showDetails(true);
      else if (!primary.includes(field) && !(draft.teamId === 'home' && ['actor', 'blockers'].includes(field))) return;
      return showSelection(selectField(draft, field));
    }
    if (id.startsWith('digit:')) {
      return showSelection(inputDigit(draft, keyboardField, id.slice(6), players, settings), true);
    }
  } catch (error) { notify(error.message); }
});

renderMatch();

async function loadPlans() {
  const [receiveResult, defenseResult] = await Promise.allSettled([loadExamples(), loadDefenseExamples()]);
  if (receiveResult.status === 'fulfilled') {
    examples = receiveResult.value;
    book = currentExamples();
  }
  if (defenseResult.status === 'fulfilled') {
    defenseDefaults = defenseResult.value;
    defenseBook = defenseDefaults;
  }
  initialBooks = await library.init();
  try { Object.assign(settings, preferences(await library.keyboardPreferences())); }
  catch { notify('Réglages clavier indisponibles. Utilisation des touches par défaut.'); }
  try { presetConfig = presets(await library.presetPreferences()); }
  catch { notify('Presets indisponibles. Utilisation des réglages initiaux.'); }
  draft = suggestedDraft();
  initKeyboardHelp(settings, settingsChanged);
  keyboardField = undefined;
  book = initialBooks.reception ?? book;
  defenseBook = initialBooks.defense ?? defenseBook;
  if (!book || !defenseBook) notify('Certains plans sont indisponibles. Vérifiez le serveur local.');
  initEditor({
    getState: () => session.current,
    getBook: defending => defending ? defenseBook : book,
    currentExamples: defending => defending ? defenseDefaults : currentExamples(),
    async onSave(saved, defending) {
      if (defending) {
        defenseBook = saved;
        defenseUI.reset();
      } else book = saved;
      const key = defending ? 'defense' : 'reception';
      const stored = await library.save({ custom: { key, book: saved } });
      if (!stored) throw new Error('Vérifiez le stockage local.');
      initialBooks[key] = saved;
    },
    onReturn: () => { renderCourt(); renderSelection(); },
  });
  initPresetsPage({
    getConfig: () => presetConfig, getContext: presetContext, getAction: () => draft.actionType,
    async save(config) {
      try { await library.presetPreferences(config); }
      catch { notify('Presets appliqués pour cette session seulement. Stockage local indisponible.'); }
      presetConfig = config;
      if (!quickEdit) {
        draft = prepare(draft);
        if (!draft.actorId && ['SET', 'SERVICE', 'ATTACK'].includes(draft.actionType) && draft.teamId === 'home') {
          if (!draft.suggestedActorId) draft = selectField(draft, 'actor').draft;
          else if (draft.actionType === 'SET' && autoSaveEnabled(settings, config.general.SET)) {
            draft = selectField(draft, 'recipient').draft;
          }
        }
        if (!hasInput(draft)) keyboardField = undefined;
      }
      renderSelection();
      saveView();
    },
  });
  library.route();
  renderCourt();
  renderSelection();
}
loadPlans().catch(error => notify(error.message)).finally(() => {
  document.querySelector('main').inert = false;
  document.querySelector('header').inert = false;
});
