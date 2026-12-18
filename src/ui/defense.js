import { opponentReturns } from '../../data/action-definitions.js';
import { latestAttack } from '../core/rally.js';
import { attackOrigin, defenseFormation, mainAttacks, variants } from '../tactics/defense.js';

export const attackLabels = {
  ...opponentReturns,
  OUTSIDE_4: 'Attaque adverse en 4', OPPOSITE_2: 'Attaque adverse en 2',
};
const variantLabels = {
  DOUBLE_LINE: 'Double · ligne', DOUBLE_CROSS: 'Double · diagonale',
  SINGLE_LINE: 'Simple · ligne', SINGLE_CROSS: 'Simple · diagonale',
};
const taskLabels = {
  BLOCK: 'Contre', LINE: 'Ligne', CROSS: 'Diagonale', SHORT: 'Courte', TIP: 'Feintes', DEEP: 'Profonde',
};

export function describeDuties(player) {
  return player.responsibilities.map(key => taskLabels[key]).join(' / ');
}

export function defenseSummary(view) {
  const numbers = group => group.map(p => 'n° ' + p.number).join(' et ');
  return 'Contre ' + numbers(view.blockers) + ' · Décrochage ' + numbers(view.droppers);
}

export function fillVariants(select) {
  select.replaceChildren(...variants.map(key => new Option(variantLabels[key], key)));
}

export function observedText(entry, team) {
  const player = team.players.find(p => p.id === entry.touchedBy);
  return [entry.landingZone && 'Chute Z' + entry.landingZone, player && 'Touché par le n° ' + player.number]
    .filter(Boolean).join(' · ');
}

export function initDefense(redraw) {
  const el = id => document.getElementById(id);
  const variantsBar = el('defense-variant');
  const zones = el('defense-zones');
  const overrides = new Map();
  zones.onclick = () => {
    zones.setAttribute('aria-pressed', zones.getAttribute('aria-pressed') !== 'true');
    redraw();
  };
  for (const button of variantsBar.children) {
    button.onclick = () => {
      const [size, angle] = variantsBar.dataset.variant.split('_');
      overrides.set(variantsBar.dataset.plan, (button.dataset.size || size) + '_' + (button.dataset.angle || angle));
      redraw();
    };
  }

  function show(active, state, home, book, options, preview) {
    el('defense-tools').hidden = !active;
    variantsBar.hidden = zones.hidden = true;
    if (!active) return null;
    const type = preview === undefined ? latestAttack(state.set.entries)?.attackType : preview;
    const summary = el('alignment');
    options.origin = attackOrigin(type);
    if (!mainAttacks.includes(type) || !book) {
      summary.textContent = type ? 'Aucun plan dédié · Vue par postes' : 'Défense · Vue par postes';
      return null;
    }
    try {
      const key = 'P' + home.find(p => p.regular.role === 'SETTER')?.post + '-' + type;
      const view = defenseFormation(home, type, book, overrides.get(key));
      variantsBar.dataset.plan = key;
      variantsBar.dataset.variant = view.variant;
      zones.hidden = variantsBar.hidden = false;
      const [size, angle] = view.variant.split('_');
      for (const button of variantsBar.children) {
        button.setAttribute('aria-pressed', button.dataset.size === size || button.dataset.angle === angle);
      }
      if (zones.getAttribute('aria-pressed') === 'true') options.zones = view.zones;
      summary.textContent = defenseSummary(view);
      return view;
    } catch (error) {
      summary.textContent = error.message;
      return null;
    }
  }
  return { show, reset: () => overrides.clear(), snapshot: () => [...overrides],
    restore(pairs = []) { overrides.clear(); for (const [key, value] of pairs) overrides.set(key, value); } };
}
