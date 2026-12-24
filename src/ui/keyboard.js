import { commands, chord, defaultBindings, displayKey, shortcutFor, validateBindings } from '../core/shortcuts.js';
import { profiles } from '../core/assistance.js';
import { button, control, node } from './dialog.js';

/** The dialog is also used for incomplete drafts. Neither closing nor Escape discards input. */
export function askDraft({ title, message, saveLabel, save, discardLabel, discard }) {
  const box = control('pending');
  if (box.open) return;
  control('pending-title').textContent = title;
  control('pending-info').textContent = message;
  const choose = callback => () => { box.close(); callback?.(); };
  control('pending-keep').onclick = choose();
  control('pending-save').hidden = !save;
  control('pending-save').textContent = saveLabel ?? '';
  control('pending-save').onclick = choose(save);
  control('pending-drop').textContent = discardLabel;
  control('pending-drop').onclick = choose(discard);
  box.showModal();
}

/** Keyboard dispatch is scoped to the live match. Tab is contextual only on the entry surface. */
export function listenForCommands(settings, moveCursor, execute) {
  const surface = control('console');
  document.addEventListener('keydown', event => {
    if (document.querySelector('main').inert || document.querySelector('main').hidden || !control('matches-page').hidden || !control('editor').hidden ||
      document.querySelector('dialog[open]')) return;
    const id = shortcutFor(event, settings.bindings);
    const active = event.target === surface;
    if (!id) {
      if (active && surface.dataset.field === 'observedPosition' && /^Arrow(Left|Right|Up|Down)$/.test(event.key)
        && !event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.altKey && moveCursor(event.key)) event.preventDefault();
      return;
    }
    const page = event.target === document.body || event.target === document;
    if (['next', 'previous', 'exit'].includes(id) && !active) return;
    if (event.repeat) { event.preventDefault(); return; }
    if (!active && !page && ['Tab', 'Enter', ' '].includes(event.key)) return;
    if (execute(id) !== false) event.preventDefault();
  });
}

export function initKeyboardHelp(settings, changed) {
  const dialog = control('shortcuts');
  const error = control('key-error');
  let bindings;
  let listening;
  const descriptions = {
    EXPRESS: 'Joueur puis validation. Pour une passe accélérée, choisissez le destinataire. Au contre, ajoutez les participants.',
    ASSISTE: 'Parcours principal du geste avec validation manuelle. Les champs facultatifs peuvent être ignorés.',
    DETAILLE: 'Le parcours inclut aussi les autres options principales. Plus de détails ouvre les champs secondaires.',
  };
  const names = { advance: 'advance', 'skip-filled': 'skipFilled', 'auto-save': 'autoSave', 'include-point': 'pointPolicy' };
  function showPreferences() {
    control('current-profile').textContent = profiles[settings.profile];
    control('profile-info').textContent = descriptions[settings.profile];
    for (const item of control('profiles').children) item.setAttribute('aria-pressed', item.dataset.profile === settings.profile);
    for (const [id, name] of Object.entries(names)) {
      control(id).checked = name === 'pointPolicy' ? settings.pointPolicy === 'INCLUDE' : settings[name];
    }
    control('auto-save').disabled = settings.profile !== 'EXPRESS';
    const key = id => displayKey(settings.bindings[id][0]);
    control('key-guide').textContent = key('next') + ' avance, ' + key('previous') + ' revient, ' +
      key('record') + ' enregistre et ' + key('exit') + ' rend la navigation à la page. Pour activer le parcours, choisissez un geste.';
  }
  for (const [profile, label] of Object.entries(profiles)) {
    const item = button(label, () => { settings.profile = profile; showPreferences(); changed(); });
    item.dataset.profile = profile;
    control('profiles').append(item);
  }
  for (const [id, name] of Object.entries(names)) {
    control(id).onchange = () => {
      const checked = control(id).checked;
      settings[name] = name === 'pointPolicy' ? (checked ? 'INCLUDE' : 'ASK') : checked;
      changed();
    };
  }
  function drawMap() {
    listening = null;
    const map = control('key-map');
    map.replaceChildren();
    error.textContent = '';
    for (const { id, label } of commands) {
      map.append(node('span', label));
      for (let index = 0; index < 2; index++) {
        const name = () => displayKey(bindings[id][index] ?? 'Ajouter');
        const cell = button(name(), () => {
          listening = cell;
          cell.textContent = 'Touche…';
          cell.focus();
        });
        cell.dataset.command = id;
        cell.setAttribute('aria-label', label + (index ? ' · alternative' : '') + ' · ' + name());
        cell.onblur = () => { listening = null; cell.textContent = name(); };
        cell.onkeydown = event => {
          if (listening !== cell) return;
          event.preventDefault();
          if (event.repeat) return;
          const token = chord(event);
          if (!token) return;
          if (index && token === 'Backspace') bindings[id].splice(1);
          else bindings[id][index] = token;
          cell.setAttribute('aria-label', label + ' · ' + name());
          cell.blur();
          cell.focus();
          try { validateBindings(bindings); error.textContent = ''; }
          catch (issue) { error.textContent = issue.message; }
        };
        map.append(cell);
      }
    }
  }
  control('reset-keys').onclick = () => { bindings = structuredClone(defaultBindings); drawMap(); };
  control('apply-keys').onclick = () => {
    try { settings.bindings = validateBindings(bindings); }
    catch (issue) { error.textContent = issue.message; return; }
    showPreferences();
    changed();
    dialog.close();
  };
  control('help').onclick = () => {
    bindings = structuredClone(settings.bindings);
    drawMap();
    showPreferences();
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  showPreferences();
}
