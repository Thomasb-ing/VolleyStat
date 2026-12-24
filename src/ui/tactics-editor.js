import { demo, roles } from '../../data/demo.js';
import { createRotation, onCourt, rotate, rotationName } from '../core/rotation.js';
import { formation, placement, rotationKeys, validatePlaybook } from '../tactics/serve-receive.js';
import { defenseFormation, mainAttacks, swapBackAssignments, swapFrontAssignments, validateDefense } from '../tactics/defense.js';
import { latestAttack } from '../core/rally.js';
import { attackLabels, defenseSummary, describeDuties, fillVariants } from './defense.js';
import { downloadTactics, parsePlaybook } from '../storage/tactics.js';
import { drawCourt, drawVertices } from './court.js';
import { fromSvg, toSvg } from './coordinates.js';

export function hintText(hints) {
  return hints.length ? 'Repères à vérifier · ' + hints.join(' · ') + '. Vérifiez les pieds.'
    : 'Ordre indicatif à la frappe · Vérifiez la position des pieds.';
}

/** Keep an editable copy independent of the match and the active playbook. */
export function initEditor({ getState, getBook, currentExamples, onSave, onReturn }) {
  const ui = id => document.getElementById(id);
  const svg = ui('practice');
  const mode = ui('edit-mode');
  const item = ui('edit-item');
  const vertex = ui('vertex');
  const libero = ui('preview-libero');
  const message = ui('edit-message');
  const origin = ui('edit-origin');
  const variant = ui('edit-variant');
  const blockers = ui('edit-blockers');
  const coverage = ui('edit-coverage');
  const receiveModes = [...mode.options];
  const defenseModes = [new Option('Positions prévues', 'defense'), new Option('Zones de couverture', 'zones')];
  origin.replaceChildren(...mainAttacks.map(type => new Option(attackLabels[type].replace('Attaque adverse en ', 'Poste '), type)));
  fillVariants(variant);
  let defending = false;
  const drafts = new Map();
  let undoStack = [];
  let draft;
  let key;
  let team;
  let initial;
  let preview;
  let drag = null;
  let editedLineup;

  function route() {
    const editing = ['#tactiques', '#defense-editor'].includes(location.hash);
    document.querySelector('header').hidden = editing || ['#matchs', '#presets'].includes(location.hash);
    document.querySelector('main').hidden = editing || ['#matchs', '#presets'].includes(location.hash);
    ui('editor').hidden = !editing;
    if (!editing) {
      drag = null;
      if (draft) {
        drafts.set(defending, { draft, undoStack, editedLineup, key, type: origin.value, mode: mode.value });
        onReturn();
      }
      return;
    }
    defending = location.hash === '#defense-editor';
    if (!getBook(defending)) {
      location.hash = '#match';
      return;
    }
    const { teams, set } = getState();
    ui('editor-title').textContent = defending ? 'Défense 5-1' : 'Réception 5-1';
    ui('editor-plan-title').textContent = defending ? 'Plan de défense' : 'Plan de réception';
    ui('defense-settings').hidden = !defending;
    mode.replaceChildren(...(defending ? defenseModes : receiveModes));
    const previous = drafts.get(defending);
    if (previous?.undoStack.length && previous.editedLineup === set.rotations.home.lineup.starters) {
      ({ draft, undoStack, editedLineup, key } = previous);
      origin.value = previous.type;
      mode.value = previous.mode;
      message.textContent = 'Brouillon retrouvé. Enregistrez pour l’appliquer au match.';
      refresh(true);
      return;
    }
    editedLineup = set.rotations.home.lineup.starters;
    team = teams.home;
    message.textContent = '';
    try {
      initial = createRotation(team, set.rotations.home.lineup.starters);
    } catch {
      team = demo.teams.home;
      initial = createRotation(team, demo.lineups.home);
      message.textContent = 'Effectif hors 5-1. Aperçu sur la composition exemple.';
    }
    key = rotationName(teams.home, set.rotations.home) || 'P1';
    libero.disabled = !team.players.some(p => p.role === 'LIBERO');
    libero.checked = !libero.disabled && Boolean(set.rotations.home.libero);
    draft = structuredClone(getBook(defending));
    undoStack = [];
    const type = latestAttack(set.entries)?.attackType;
    origin.value = mainAttacks.includes(type) ? type : mainAttacks[0];
    mode.value = defending ? 'defense' : 'reception';
    refresh(true);
  }

  function previewCourt() {
    let order = initial;
    while (rotationName(team, order) !== key) order = rotate(order);
    const members = onCourt(team, order);
    if (!libero.checked) return members;
    const middle = members.find(entry => entry.row === 'back' && entry.regular.role.startsWith('MIDDLE_'));
    const activeId = getState().set.rotations.home.libero?.playerId;
    const player = team.players.find(p => p.id === activeId) ?? team.players.find(p => p.role === 'LIBERO');
    return members.map(entry => entry === middle ? { ...entry, player } : entry);
  }

  function currentPlan() {
    if (!defending) return draft.rotations[key];
    const choice = draft.rotations[key][origin.value];
    return choice.variants[choice.variant];
  }

  function currentPoint() {
    const plan = currentPlan();
    if (mode.value === 'zones') return plan.zones[item.value][Number(vertex.value)];
    return defending ? plan.positions[item.value] : placement(plan, mode.value, item.value);
  }

  function anchor(plan) {
    return plan.blockerCount === 1 ? plan.blockers[0] : plan.droppers[0];
  }

  function fillBlockers() {
    const plan = currentPlan();
    const front = preview.players.filter(p => p.row === 'front');
    blockers.replaceChildren(...front.map(candidate => {
      const group = plan.blockerCount === 1 ? [candidate] : front.filter(p => p !== candidate);
      return new Option(group.map(p => 'N° ' + p.number + ' · ' + roles[p.role].label).join(' + '), candidate.tacticalRole);
    }));
    blockers.value = anchor(plan);
  }

  function populateVertices() {
    const points = currentPlan().zones[item.value];
    vertex.replaceChildren(...points.map((_, i) => new Option('Sommet ' + (i + 1), i)));
  }

  function refresh(rebuild = false) {
    const editingZone = mode.value === 'zones';
    const phase = editingZone ? 'reception' : mode.value;
    preview = defending ? defenseFormation(previewCourt(), origin.value, draft) : formation(previewCourt(), phase, draft);
    const { players, zones, hints = [] } = preview;
    if (defending && rebuild) {
      variant.value = preview.variant;
      fillBlockers();
    }
    if (rebuild) {
      const previous = item.value;
      const options = editingZone ? zones.map(zone => {
        const owner = players.find(p => p.id === zone.playerId);
        return new Option('N° ' + owner.number + ' · ' + (defending ? describeDuties(owner) : roles[owner.role].label), zone.role);
      }) : players.map(p => new Option('N° ' + p.number + ' · ' + p.name + ' · ' + roles[p.role].label, p.tacticalRole));
      item.replaceChildren(...options);
      if (options.some(option => option.value === previous)) item.value = previous;
      if (editingZone) populateVertices();
      ui('item-label').textContent = editingZone ? (defending ? 'Zone du joueur' : 'Zone du réceptionneur') : 'Joueur';
      ui('vertex-field').hidden = !editingZone;
      ui('edit-help').textContent = editingZone
        ? 'Glissez les sommets numérotés de la zone sélectionnée ou entrez leurs coordonnées.'
        : 'Déplacez un joueur ou modifiez ses coordonnées. Origine à gauche du filet. Les flèches du clavier déplacent le repère de 10 cm.';
      for (const button of ui('rotation-picker').children) button.setAttribute('aria-pressed', button.textContent === key);
    }
    const backPlayer = defending && !editingZone && players.find(p => p.tacticalRole === item.value && p.row === 'back');
    ui('coverage-field').hidden = !backPlayer;
    if (backPlayer) {
      coverage.replaceChildren(...players.filter(p => p.row === 'back').map(p =>
        new Option(describeDuties(p) + ' · N° ' + p.number, p.tacticalRole)));
      coverage.value = item.value;
    }
    const markers = drawCourt(svg, players, roles, {
      half: true, origin: preview.origin, zones: defending || phase === 'reception' ? zones : [],
      selectedZone: editingZone ? item.value : null,
      target: phase === 'reception' ? preview.setterTarget : null,
    });
    markers.forEach((marker, index) => {
      marker.setAttribute('aria-pressed', players[index].tacticalRole === item.value);
      marker.tabIndex = editingZone ? -1 : 0;
    });
    if (editingZone) {
      drawVertices(svg, currentPlan().zones[item.value]);
      svg.querySelector('[data-vertex="' + vertex.value + '"]').classList.add('active');
    }
    const point = currentPoint();
    ui('metres-x').value = point.x;
    ui('metres-y').value = point.y;
    ui('editor-check').textContent = defending ? defenseSummary(preview) + ' · ' +
      describeDuties(players.find(p => p.tacticalRole === item.value)) : phase === 'reception' ? hintText(hints) :
      phase === 'movement' ? 'Après le service · La position du passeur est son point de destination.' : 'Après réception · Les joueurs sont libres de se déplacer.';
    ui('editor-check').classList.toggle('warning', hints.length > 0);
    ui('plan-origin').textContent = (draft.kind === 'example' ? 'Exemples modifiables' : 'Plan personnalisé') +
      (undoStack.length ? ' · Modifications en attente' : ' · ' + team.name);
    ui('undo-edit').disabled = !undoStack.length;
  }

  function remember(whole = false) {
    const type = origin.value;
    const change = { key, type };
    if (defending && !whole) change.choice = structuredClone(draft.rotations[key][type]);
    else change.book = structuredClone(draft);
    undoStack.push(change);
    message.textContent = '';
  }
  function undoEdit() {
    const change = undoStack.pop();
    key = change.key;
    origin.value = change.type;
    if (change.choice) draft.rotations[key][origin.value] = change.choice;
    else draft = change.book;
    refresh(true);
  }

  function move(point) {
    Object.assign(currentPoint(), point);
    refresh();
  }

  function pointer(event) {
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    return point.matrixTransform(svg.getScreenCTM().inverse());
  }
  svg.onpointerdown = event => {
    if (drag || event.button !== 0) return;
    const target = event.target.closest(mode.value === 'zones' ? '.vertex' : '.player');
    if (!target) return;
    if (mode.value === 'zones') vertex.value = target.dataset.vertex;
    else item.value = preview.players.find(p => p.id === target.dataset.player).tacticalRole;
    const start = pointer(event);
    const { x, y } = toSvg(currentPoint());
    drag = { id: event.pointerId, start, x, y, moved: false };
    svg.setPointerCapture(event.pointerId);
    refresh();
  };
  svg.onpointermove = event => {
    if (!drag || drag.id !== event.pointerId) return;
    const point = pointer(event);
    const dx = point.x - drag.start.x;
    const dy = point.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    if (!drag.moved) remember();
    drag.moved = true;
    move(fromSvg({ x: drag.x + dx, y: drag.y + dy }));
  };
  svg.onpointerup = svg.onlostpointercapture = () => { drag = null; };
  svg.onpointercancel = () => {
    if (drag?.moved) undoEdit();
    drag = null;
  };
  svg.onkeydown = event => {
    const player = preview.players.find(p => p.id === event.target.dataset.player);
    if (!player || mode.value === 'zones') return;
    const offsets = { ArrowRight: [10, 0], ArrowLeft: [-10, 0], ArrowDown: [0, 10], ArrowUp: [0, -10] };
    if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    item.value = player.tacticalRole;
    const [dx, dy] = offsets[event.key];
    remember();
    const start = toSvg(player.position);
    move(fromSvg({ x: start.x + dx, y: start.y + dy }));
    svg.querySelector('[data-number="' + player.number + '"]').focus();
  };
  for (const axis of ['x', 'y']) {
    const input = ui('metres-' + axis);
    input.onchange = () => {
      const value = input.valueAsNumber;
      if (!Number.isFinite(value) || value < 0 || value > 9) {
        message.textContent = 'Saisissez une valeur entre 0 et 9 m.';
        refresh();
        return;
      }
      remember();
      move({ [axis]: value });
    };
  }
  for (const name of rotationKeys) {
    const button = document.createElement('button');
    button.textContent = name;
    button.onclick = () => { key = name; refresh(true); };
    ui('rotation-picker').append(button);
  }
  mode.onchange = libero.onchange = () => refresh(true);
  item.onchange = () => { if (mode.value === 'zones') populateVertices(); refresh(); };
  vertex.onchange = () => refresh();
  origin.onchange = () => refresh(true);
  variant.onchange = () => {
    remember();
    draft.rotations[key][origin.value].variant = variant.value;
    refresh(true);
  };
  blockers.onchange = () => {
    remember();
    const plan = currentPlan();
    draft.rotations[key][origin.value].variants[variant.value] = swapFrontAssignments(plan, anchor(plan), blockers.value);
    refresh(true);
  };
  coverage.onchange = () => {
    remember();
    const plan = currentPlan();
    draft.rotations[key][origin.value].variants[variant.value] = swapBackAssignments(plan, item.value, coverage.value);
    refresh(true);
  };
  ui('undo-edit').onclick = undoEdit;
  ui('reset-plan').onclick = () => {
    remember();
    const original = currentExamples(defending).rotations[key];
    if (defending) draft.rotations[key][origin.value] = structuredClone(original[origin.value]);
    else draft.rotations[key] = structuredClone(original);
    refresh(true);
  };
  ui('save-plan').onclick = async () => {
    ui('save-plan').disabled = true;
    try {
      const saved = (defending ? validateDefense : validatePlaybook)({ ...draft, kind: 'custom' });
      draft = saved;
      undoStack.length = 0;
      refresh();
      message.textContent = 'Enregistrement en cours…';
      await onSave(structuredClone(saved), defending);
      if (draft !== saved || undoStack.length) return;
      message.textContent = defending ? '24 plans défensifs enregistrés dans ce navigateur.' : 'Six rotations enregistrées dans ce navigateur.';
    } catch (error) {
      message.textContent = 'Enregistrement impossible. ' + error.message + ' Vous pouvez exporter un fichier JSON.';
    } finally { ui('save-plan').disabled = false; }
  };
  ui('export-plan').onclick = () => {
    try { downloadTactics({ ...draft, kind: 'custom' }); }
    catch (error) { message.textContent = error.message; }
  };
  ui('import-plan').onclick = () => ui('import-file').click();
  ui('import-file').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const validator = defending ? validateDefense : validatePlaybook;
      const previous = draft;
      const imported = parsePlaybook(await file.text(), validator);
      if (previous !== draft || ui('editor').hidden) return;
      remember(true);
      draft = imported;
      refresh(true);
      message.textContent = 'Six rotations importées. Enregistrez pour les appliquer au match.';
    } catch (error) { message.textContent = error.message; }
    event.target.value = '';
  };
  window.addEventListener('hashchange', route);
  route();
}
