import { isAutomatic } from '../core/field-sources.js';
import { sourceLabels } from './presets.js';
import { acceptActor, forManualSave } from '../core/assistance.js';
import { displayKey } from '../core/shortcuts.js';
import { roles } from '../../data/demo.js';
import { ActionDefinitions, fieldsFor, choicesFor, blockSizes, opponentOrigins, compactResults, shortLabels } from '../../data/action-definitions.js';
import { confirmBlockers, observePosition, createDraft, destinationSide, focusField, readyToRecord, toggleCollective, toggleOption } from '../core/action-draft.js';
import { button, control, node } from './dialog.js';
import { eventLabels, causeLabels } from './recording.js';
import { icon } from './icons.js';

function instruction(draft, suggestion) {
  if (!draft.actionType) return 'Choisissez une action';
  if (draft.activeField === 'observedPosition') return 'Position réelle · touchez le terrain ou utilisez les flèches';
  if (draft.activeField === 'actor' && suggestion) return ActionDefinitions[draft.actionType].instruction + ' · n° ' + suggestion.number + ' proposé';
  if (draft.activeField === 'blockTouchId') return 'Sélectionnez le contreur qui a touché le ballon';
  if ((draft.teamFault || draft.actionType === 'UNKNOWN') && draft.activeField === 'actor') return 'Enregistrez le geste';
  if (draft.activeField === 'blockers' && draft.blockerIds?.length) {
    return draft.blockersComplete ? 'Contre ' + blockSizes[draft.blockerIds.length].toLowerCase() :
      'Ajoutez un contreur ou confirmez la liste complète';
  }
  if (draft.activeField === 'touch') return draft.touchedBy ? 'Validez ou changez le contact' : 'Sélectionnez le joueur ayant touché le ballon';
  if (draft.activeField === 'landing') return draft.landingZone ? 'Validez ou changez la chute' : 'Sélectionnez la zone de chute';
  if (draft.activeField === 'origin') return draft.origin ? 'Validez ou changez le départ' : 'Sélectionnez la zone de départ';
  if (draft.activeField === 'recipient') {
    if (draft.recipientId) return draft.actionType === 'SET' ? 'Passe schématique · validez ou changez de cible' : 'Validez ou changez de destinataire';
    return draft.actionType === 'SET' ? 'Sélectionnez le destinataire de la passe' : 'Sélectionnez le destinataire';
  }
  if (draft.activeField === 'destination') {
    if (draft.destination) return draft.destination.out ? 'Hors terrain · validez ou déplacez la cible' : 'Cible Z' + draft.destination.zone + ' · validez ou déplacez la cible';
    return destinationSide(draft) === 'away' ? 'Sélectionnez la zone adverse' : 'Sélectionnez la zone dans notre camp';
  }
  if (draft.actorId) return 'Auteur sélectionné · modifiez ou enregistrez';
  return ActionDefinitions[draft.actionType].instruction;
}

function group(parent, label, entries, handler, selected, key, shortcuts, bindings, source) {
  if (!entries.length) return;
  const wrapper = node('div', '', 'option-group');
  const buttons = node('div', '', 'choices-row');
  buttons.setAttribute('role', 'group');
  buttons.setAttribute('aria-label', label);
  buttons.dataset.group = key;
  for (const [value, text] of entries) {
    const item = button(key === 'outcome' ? compactResults[value] ?? text : text, () => handler(value));
    if (shortcuts && Object.keys(shortcuts).length) {
      const digit = Object.keys(shortcuts).find(number => shortcuts[number] === value);
      const keyName = bindings['digit:' + digit][0];
      item.dataset.digit = digit;
      item.setAttribute('aria-keyshortcuts', keyName);
      item.title = text;
      item.setAttribute('aria-label', digit + ' · ' + text);
      item.replaceChildren(node('b', digit === keyName ? digit : digit + ' · ' + displayKey(keyName)), node('span', key === 'outcome' ? compactResults[value] ?? text : shortLabels[text] ?? text));
    }
    item.dataset.option = key;
    item.dataset.value = value;
    item.setAttribute('aria-pressed', value === selected);
    if (key === 'outcome') {
      item.title = text;
      item.setAttribute('aria-label', item.dataset.digit + ' · ' + text);
    }
    if (value === selected && isAutomatic(source)) {
      item.dataset.source = source;
      const hint = 'Auto · ' + sourceLabels[source];
      item.title = text + ' · ' + hint;
      item.setAttribute('aria-label', item.getAttribute('aria-label') + ' · ' + hint);
    }
    buttons.append(item);
  }
  const currentLabel = entries.find(([value]) => value === selected)?.[1];
  const heading = node('h3', currentLabel && ['quality', 'outcome'].includes(key) ? label + ' · ' + currentLabel : label);
  if (currentLabel && isAutomatic(source)) heading.append(node('small', 'Auto', 'auto-label'));
  wrapper.append(heading, buttons);
  parent.append(wrapper);
}

function resultButtons(def, draft, bindings, enabled, submit) {
  const section = node('div', '', 'quick-results');
  const title = node('h3', 'Valider le geste');
  if (draft.outcome) {
    title.append(' · ' + (compactResults[draft.outcome] ?? def.outcomes[draft.outcome]));
    if (isAutomatic(draft.fieldSources?.outcome)) title.append(node('small', 'Auto', 'auto-label'));
  }
  const row = node('div', '', 'result-row');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', 'Enregistrer avec ce résultat');
  for (const [key, result] of Object.entries(def.quickResults)) {
    const keys = bindings['result:' + key];
    const effect = result.winner === 'home' ? 'Point gagné' : result.winner ? 'Point perdu' : 'Continuer';
    const item = button('', event => {
      if (event.detail <= 1) submit(key, draft);
    });
    item.dataset.result = key;
    item.dataset.winner = result.winner ?? 'none';
    item.disabled = !enabled;
    item.title = result.label + ' · ' + effect + ' (' + keys.map(displayKey).join(' / ') + ')';
    item.setAttribute('aria-label', result.label + ' · ' + effect);
    item.setAttribute('aria-keyshortcuts', keys.join(' '));
    const caption = node('small', result.winner === 'home' ? 'Nous +1' : result.winner ? 'Adv. +1' : 'Suite');
    caption.prepend(node('b', displayKey(keys[0]).replace('Maj+', '⇧')));
    item.append(node('span', result.label), caption);
    row.append(item);
  }
  section.append(title, row);
  return section;
}

/** Button-only entry panel. Rendering never writes a match event. */
export function initConsole({ update, select, cancel, save, submitResult, changeCause, notify, opponent, settings }) {
  const panel = control('draft-options');
  const extra = control('extra-options');
  const actor = control('actor');
  const cause = control('end-cause');
  const details = control('gesture-details');
  const history = document.querySelector('.rally');
  let expanded = false;
  let drawer = null;
  let previousDraft;
  const open = name => {
    drawer = drawer === name ? null : name;
    expanded = false;
    control('draft-body').scrollTop = 0;
    render(...previousDraft);
    if (drawer) extra.querySelector('button').focus({ preventScroll: true });
  };
  control('extra-event').onclick = () => open('away');
  cause.onclick = () => open('cause');
  control('cancel-draft').onclick = cancel;
  control('record').onclick = save;
  for (const item of document.querySelectorAll('[data-attack]')) {
    item.onclick = () => item.dataset.attack === 'FREE_BALL' ? select(createDraft('FREE_BALL', 'away', 'FREE_BALL')) :
      opponent(item.dataset.attack);
  }

  function renderDrawer(draft, endCause) {
    extra.hidden = !drawer;
    panel.hidden = Boolean(drawer);
    control('extra-event').setAttribute('aria-expanded', drawer === 'away');
    cause.setAttribute('aria-expanded', drawer === 'cause');
    if (!drawer) return;
    extra.replaceChildren();
    const back = button('← Retour au geste', () => open(drawer));
    extra.append(back);
    if (drawer === 'cause') {
      group(extra, 'Cause de fin d’échange', Object.entries(causeLabels), value => {
        drawer = null;
        changeCause(value === endCause ? null : value);
      }, endCause, 'cause');
    } else {
      group(extra, 'Détailler une attaque adverse', Object.entries(opponentOrigins), value =>
        select(createDraft('ATTACK', 'away', value)), null, 'extra');
      group(extra, 'Autre geste adverse', Object.entries(eventLabels).filter(([id]) => !ActionDefinitions[id].opponentFields.includes('touch')),
        value => select(createDraft(value, 'away')), null, 'opponent');
      extra.append(button('Notre équipe · Action non identifiée', () => select(createDraft('UNKNOWN'))));
    }
  }

  function render(draft, players, set, suggestion, keyboardField, awaitingAttack, editing, accelerated) {
    previousDraft = [draft, players, set, suggestion, keyboardField, awaitingAttack, editing, accelerated];
    const focused = document.activeElement;
    const { actionType: type, teamId, actorId, activeField } = draft;
    const other = teamId === 'away';
    const find = id => players.find(player => player.id === id);
    const current = find(actorId);
    const label = id => 'N° ' + find(id)?.number;
    const done = Boolean(set.winner);
    const def = ActionDefinitions[type];
    const participants = !other && def?.validation.actor === 'participants';
    details.hidden = !expanded;
    history.hidden = expanded;
    const title = control('draft-title');
    title.textContent = done ? 'Set terminé' : eventLabels[type] ?? 'Action';
    title.classList.toggle('away-title', other);
    control('console').classList.toggle('correcting', editing);
    control('cancel-draft').textContent = editing ? 'Abandonner' : 'Annuler';
    actor.hidden = !type || done;
    actor.disabled = other;
    actor.replaceChildren();
    if (current) {
      const badge = node('b', current.number);
      const role = roles[current.role];
      badge.style.background = role.color;
      badge.style.color = role.ink || 'white';
      actor.append(badge, role.label);
      if (type === 'SET') actor.append(node('span', 'Changer le passeur'));
    } else if (suggestion && activeField !== 'actor') {
      actor.append(node('b', suggestion.number), node('span', type === 'SET' ? 'Changer le passeur' :
        type === 'SERVICE' ? 'Changer le serveur' : 'Changer le joueur'));
    } else if (suggestion && activeField === 'actor') {
      actor.textContent = 'Utiliser le n° ' + suggestion.number;
    } else if (participants) {
      actor.textContent = draft.blockerIds?.length > 3 ? draft.blockerIds.length + ' participants' : draft.blockerIds?.map(label).join(' + ') || 'Contreurs';
    } else actor.textContent = other ? 'Adversaire' : draft.teamFault ? 'Équipe' : 'Choisir le joueur';
    actor.classList.toggle('preset-actor', Boolean(suggestion));
    actor.setAttribute('aria-label', 'Auteur · ' + actor.textContent);
    actor.onclick = () => {
      drawer = null;
      if (suggestion && activeField === 'actor') return update(acceptActor(draft, suggestion));
      update(participants ? focusField(draft, 'blockers') : focusField({ ...draft, teamFault: null }, 'actor'));
    };
    actor.setAttribute('aria-pressed', Boolean(actorId || draft.blockerIds?.length));
    const manual = forManualSave(draft, suggestion);
    control('record').disabled = done || Boolean(drawer) || !readyToRecord(manual);
    control('record-label').textContent = editing ? 'Corriger' : manual !== draft ? 'Enregistrer n° ' + suggestion.number : 'Enregistrer';
    control('field-label').textContent = done ? '' : def?.labels[keyboardField] ?? '';
    control('console').dataset.profile = settings.profile;
    control('console').dataset.field = keyboardField;
    control('console').classList.toggle('expanded', expanded);
    control('attack-origins').classList.toggle('proposed', awaitingAttack);
    actor.classList.toggle('current-field', ['actor', 'blockers'].includes(keyboardField));
    control('record').classList.toggle('current-field', keyboardField === 'record');
    control('cancel-draft').disabled = done || (!type && !drawer);
    for (const item of document.querySelectorAll('[data-attack]')) {
      item.disabled = done || editing;
      item.setAttribute('aria-pressed', other && draft.attackType === item.dataset.attack);
    }
    control('extra-event').disabled = cause.disabled = done || editing;
    cause.textContent = causeLabels[set.endCause] || 'Fin du point';
    cause.setAttribute('aria-pressed', Boolean(set.endCause));
    control('hint').textContent = done ? 'Set terminé' : awaitingAttack ? 'Choisissez l’attaque adverse ou un autre geste' : instruction(draft, suggestion);
    if (!done && suggestion && activeField === 'destination') {
      control('hint').textContent = eventLabels[type] + ' du ' + label(suggestion.id) + ' · ciblez ou validez';
    }
    if (!done && type === 'SET' && activeField === 'recipient' && !draft.recipientId && (suggestion || actorId)) {
      control('hint').textContent = 'Passe du ' + label(actorId ?? suggestion.id) +
        (accelerated ? ' · touchez le destinataire pour enregistrer' : ' · choisissez le destinataire');
    }
    renderDrawer(draft, set.endCause);
    if (drawer) return;
    panel.replaceChildren();
    if (!type || done) {
      panel.append(node('p', done ? 'Consultez le journal ou utilisez la commande sous le terrain.' :
        'Choisissez un geste ou validez directement le point.', 'console-message'));
      return;
    }
    const row = node('div', '', 'draft-fields');
    const secondary = node('div', '', 'secondary-fields');
    const option = key => value => {
      try { update(toggleOption(draft, key, value), key); }
      catch (error) { notify(error.message); }
    };
    function field(parent, key, text, handler = () => update(focusField(draft, key)), pressed = activeField === key) {
      const item = button(text, handler);
      item.dataset.field = key;
      const name = def.labels[key];
      if (name && name !== text) item.setAttribute('aria-label', name + ' · ' + text);
      item.setAttribute('aria-pressed', pressed);
      parent.append(item);
      return item;
    }
    const target = draft.destination;
    const pos = draft.observedPosition;
    const texts = {
      recipient: draft.recipientId && 'Vers ' + label(draft.recipientId),
      landing: draft.landingZone && 'Chute Z' + draft.landingZone,
      touch: draft.touchedBy && 'Contact ' + label(draft.touchedBy),
      origin: draft.origin && 'Départ Z' + draft.origin.zone,
      destination: target?.out ? 'Hors terrain' : target && 'Z' + target.zone + (target.side === 'away' ? ' adverse' : ' chez nous'),
      observedPosition: pos && pos.x + ' × ' + pos.y + ' m',
    };
    const { primary, secondary: secondaryKeys } = fieldsFor(type, teamId);
    function renderField(key, main) {
      const parent = main ? row : secondary;
      const choices = choicesFor(type, key, teamId);
      if (Object.keys(choices).length) {
        const name = def.labels[key];
        const keys = def.shortcuts[key] ?? Object.fromEntries(Object.keys(choices).map((code, index) => [index + 1, code]));
        group(main ? panel : details, name, Object.entries(choices), option(key), draft[key], key, keys, settings.bindings, draft.fieldSources?.[key]);
      } else if (key === 'teamFault') {
        field(parent, key, def.labels[key], () => update(toggleCollective(draft)), Boolean(draft.teamFault));
      } else if (key === 'blockersComplete') {
        const complete = Boolean(draft.blockersComplete);
        const size = complete ? blockSizes[draft.blockerIds.length] : 'Liste complète';
        field(parent, key, size, () => update(confirmBlockers(draft)), complete).disabled = !draft.blockerIds?.length;
      } else if (key === 'blockTouchId') {
        const title = draft.blockTouchId ? 'Contact ' + label(draft.blockTouchId) : 'Contact réel';
        field(parent, key, title, () => update(focusField(draft, activeField === key ? 'blockers' : key)))
          .disabled = !draft.blockerIds?.length || draft.outcome === 'NO_CONTACT';
      } else {
        const item = field(parent, key, texts[key] || def.labels[key]);
        if (key === 'destination') item.prepend(icon('target'));
        if (key === 'observedPosition' && pos) parent.append(button('Effacer la position', () => update(observePosition(draft, null))));
      }
    }
    const quick = !other && !editing && Object.keys(def.quickResults).length > 0;
    for (const key of primary) {
      if (quick && key === 'outcome') continue;
      renderField(key, true);
    }
    if (quick) panel.append(resultButtons(def, draft, settings.bindings, readyToRecord(manual), submitResult));
    const more = button('Plus de détails', event => {
      expanded = !expanded;
      details.scrollTop = 0;
      render(...previousDraft);
      if (expanded && event.detail === 0) details.querySelector('button')?.focus();
    });
    more.id = 'more-details';
    more.setAttribute('aria-expanded', expanded);
    more.setAttribute('aria-controls', details.id);
    row.append(more);
    panel.append(row);
    const selected = secondaryKeys.map(key => {
      if (texts[key]) return texts[key];
      const value = choicesFor(type, key, teamId)[draft[key]];
      return value && (['YES', 'NO'].includes(draft[key]) ? def.labels[key] + ' ' + value.toLowerCase() : value);
    }).filter(Boolean);
    if (settings.profile === 'EXPRESS' && !expanded) {
      const auto = primary.filter(key => isAutomatic(draft.fieldSources?.[key])).map(key => choicesFor(type, key)[draft[key]]);
      if (auto.length) selected.unshift('Auto · ' + auto.join(' · '));
    }
    const retired = def.legacyTechniques[draft.technique];
    if (retired) selected.unshift('Ancienne technique · ' + retired);
    if (selected.length) {
      more.title = selected.join(' · ');
      more.append(node('small', selected.join(' · ')));
    }
    details.replaceChildren();
    if (expanded) {
      if (quick && primary.includes('outcome')) renderField('outcome', false);
      for (const key of secondaryKeys) renderField(key, false);
      if (retired) secondary.append(button('Retirer « ' + retired + ' »', () => update({ ...draft, technique: null })));
      details.append(secondary);
    }
    for (const root of [panel, details]) {
      for (const item of root.querySelectorAll('[data-group], [data-field]')) {
        item.classList.toggle('current-field', (item.dataset.group || item.dataset.field) === keyboardField);
      }
    }
    if (focused?.dataset.option || focused?.dataset.field || focused?.id === 'more-details') {
      const equivalent = [...panel.querySelectorAll('button'), ...details.querySelectorAll('button')].find(item =>
        item.id === focused.id && item.dataset.option === focused.dataset.option &&
        item.dataset.value === focused.dataset.value && item.dataset.field === focused.dataset.field);
      equivalent?.focus({ preventScroll: true });
    }
  }
  return { render, showDetails(open) {
    drawer = null;
    expanded = open;
    details.scrollTop = 0;
  }, close() { expanded = false; drawer = null; control('draft-body').scrollTop = 0; } };
}
