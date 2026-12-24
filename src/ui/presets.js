import { ActionDefinitions, choicesFor, qualityNumber } from '../../data/action-definitions.js';
import { createDraft, pickPlayer } from '../core/action-draft.js';
import { prepareDraft, presets, presetActions, presetFields, rosterKey } from '../core/presets.js';
import { button, control, field, node, select } from './dialog.js';

const actorHints = { server: 'Serveur actuel', setter: 'Passeur en jeu', recipient: 'Destinataire de la passe' };
export const sourceLabels = { CONTEXT: 'Contexte', GENERAL: 'Général', INDIVIDUAL: 'Individuel',
  MANUAL: 'Manuel', DERIVED: 'Déduit' };
const playerName = p => 'N° ' + p.number + ' · ' + p.name;
const off = ['', 'Désactivé'];
const inherit = ['inherit', 'Réglage général'];

/** Edits a private copy. Both previews and live entry use prepareDraft, without writing a match event. */
export function initPresetsPage({ getConfig, getContext, getAction, save }) {
  const page = control('presets-page');
  const message = control('preset-message');
  const actions = control('preset-actions');
  const roster = control('preset-player');
  const general = control('preset-general');
  const individual = control('preset-individual');
  let config, type, context;
  const keyOf = id => rosterKey(context.teamName, id);

  function preview() {
    const def = ActionDefinitions[type];
    const list = control('preset-preview');
    list.replaceChildren();
    const actor = context.roster.find(p => p.id === roster.value);
    const start = createDraft(type);
    const sample = prepareDraft(actor ? pickPlayer(start, actor.id) : start, config,
      { ...context, set: { ...context.set, winner: null } });
    const hint = context.players.find(p => p.id === sample.suggestedActorId);
    function row(name, value, source) {
      const pair = node('div');
      const text = node('dd', value ?? 'Non renseigné');
      if (value && source) text.append(node('small', source));
      pair.append(node('dt', name), text);
      list.append(pair);
    }
    row(def.labels[type === 'BLOCK' ? 'blockers' : 'actor'], actor ? playerName(actor) : hint && playerName(hint),
      actor ? 'Simulation' : sourceLabels[sample.fieldSources?.actorId]);
    for (const field of presetFields) {
      const options = choicesFor(type, field);
      if (Object.keys(options).length) row(def.labels[field], options[sample[field]], sourceLabels[sample.fieldSources?.[field]]);
    }
  }

  function choice(parent, key, label, options, value, update) {
    const item = select(options, value, label);
    item.id = parent.id + '-' + key;
    item.onchange = () => { update(item.value); preview(); };
    parent.append(field(label, item));
  }

  function optionsFor(parent, record, personal) {
    const def = ActionDefinitions[type];
    for (const key of presetFields) {
      const choices = Object.entries(choicesFor(type, key));
      if (!choices.length) continue;
      const options = personal ? [inherit, off] : [off];
      for (const [value, label] of choices) options.push([value, key === 'quality' ? qualityNumber(value) + ' · ' + label : label]);
      const value = personal && !Object.hasOwn(record, key) ? 'inherit' : record[key] ?? '';
      choice(parent, key, def.labels[key], options, value, selected => {
        if (selected === 'inherit') delete record[key];
        else record[key] = selected || null;
      });
    }
  }

  function renderPlayer() {
    individual.replaceChildren();
    if (roster.value) {
      const person = config.individual[keyOf(roster.value)] ??= {};
      optionsFor(individual, person[type] ??= {}, true);
    }
    control('preset-player-help').textContent = type === 'BLOCK' ?
      'La règle individuelle vaut pour un seul participant sélectionné. Elle ne désigne aucun contact.' :
      '« Réglage général » hérite de la valeur commune. « Désactivé » laisse le champ vide pour ce joueur.';
    preview();
  }

  function render() {
    for (const item of actions.children) item.setAttribute('aria-pressed', item.dataset.type === type);
    const def = ActionDefinitions[type];
    const rules = config.general[type];
    control('preset-validation-help').textContent = type === 'SET' ?
      'La passe accélérée se valide au choix du destinataire. Modifiez la note ou la technique avant ce choix. Le score reste inchangé.' :
      'La validation automatique s’applique après une sélection explicite. Elle enregistre le geste sans attribuer de point.';
    general.replaceChildren();
    if (type !== 'BLOCK') {
      const actors = [off];
      if (def.validation.suggest) actors.push(['CONTEXT', actorHints[def.validation.suggest]]);
      for (const p of context.roster) actors.push([keyOf(p.id), playerName(p)]);
      choice(general, 'actor', 'Joueur suggéré', actors, actors.some(([id]) => id === rules.actor) ? rules.actor : '',
        value => { rules.actor = value || null; });
    }
    optionsFor(general, rules, false);
    choice(general, 'autoSave', 'Validation automatique', [['profile', 'Selon le profil'], off, ['yes',
      type === 'BLOCK' ? 'À la confirmation de la liste' : type === 'SET' ? 'Au clic sur le destinataire' : 'Au choix du joueur' ]],
    rules.autoSave == null ? 'profile' : rules.autoSave ? 'yes' : '',
    value => { rules.autoSave = value === 'profile' ? null : value === 'yes'; });
    choice(general, 'anticipate', 'Après ce geste', [['yes', 'Proposer le geste suivant'], ['', 'Ne rien proposer']],
      rules.anticipate ? 'yes' : '', value => { rules.anticipate = Boolean(value); });
    renderPlayer();
  }

  for (const def of presetActions) {
    const item = button(def.label, () => { type = def.id; render(); });
    item.dataset.type = def.id;
    actions.append(item);
  }
  roster.onchange = renderPlayer;
  control('preset-reset').onclick = () => {
    config = presets();
    roster.value = '';
    message.textContent = 'Réglages initiaux rétablis pour tous les gestes et joueurs. Enregistrez pour appliquer.';
    render();
  };
  control('preset-save').onclick = async function () {
    this.disabled = true;
    try {
      await save(presets(config));
      location.hash = '#match';
    } catch (error) { message.textContent = 'Enregistrement impossible. ' + error.message; }
    finally { this.disabled = false; }
  };
  function route() {
    const returning = !page.hidden && location.hash === '#match';
    page.hidden = location.hash !== '#presets';
    if (returning) control('console').focus({ preventScroll: true });
    if (page.hidden) return;
    config = presets(getConfig());
    context = getContext();
    type = presetActions.some(def => def.id === getAction()) ? getAction() : 'SERVICE';
    message.textContent = '';
    roster.replaceChildren(new Option('Aperçu sans choix manuel', ''));
    for (const p of context.roster) roster.add(new Option(playerName(p), p.id));
    render();
    control('preset-title').focus();
  }
  window.addEventListener('hashchange', route);
  route();
}
