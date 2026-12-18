import { zoneRows as zones, zoneAt } from '../core/spatial.js';
import { layoutTargets, courtWidth, netY, toSvg, unitsPerMeter } from './coordinates.js';

const namespace = 'http://www.w3.org/2000/svg';
function element(tag, attributes, text) {
  const node = document.createElementNS(namespace, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

function drawSurface(svg, half) {
  const prefix = svg.id + '-';
  const third = 3 * unitsPerMeter;
  const height = netY * 2;
  svg.setAttribute('viewBox', half ? '-108 798 1116 1140' : `-84 -62 ${courtWidth + 168} ${height + 124}`);
  svg.innerHTML = `
    <defs>
      <linearGradient id="${prefix}floor" x2="0" y2="100%">
        <stop stop-color="#ffac71"/><stop offset="1" stop-color="#ff9659"/>
      </linearGradient>
      <pattern id="${prefix}boards" width="360" height="96" patternUnits="userSpaceOnUse">
        <path fill="#fff" opacity=".055" d="M0 0h360v24H0zM0 72h220v24H0zM120 24h240v24H120z"/>
        <path fill="none" stroke="#9d471a" stroke-opacity=".09" stroke-width="1.5"
          d="M0 0H360M0 24H360M0 48H360M0 72H360M20 0v24m100 0v24m158 0v24m-58 0v24"/>
      </pattern>
      <clipPath id="${prefix}inside"><rect x="-5" y="${half ? netY : -5}" width="910" height="1810"/></clipPath>
      <pattern id="${prefix}mesh" width="16" height="12" patternUnits="userSpaceOnUse">
        <path d="M0 0H16M0 0V12" stroke="#193e52" stroke-width="3"/>
      </pattern>
    </defs>
    <g aria-hidden="true" clip-path="url(#${prefix}inside)">
      <rect width="${courtWidth}" height="${height}" fill="url(#${prefix}floor)"/>
      <rect width="${courtWidth}" height="${height}" fill="url(#${prefix}boards)"/>
      <path d="M${third} 0v${height} M${third * 2} 0v${height}"
        stroke="white" opacity=".62" stroke-width="4" stroke-dasharray="14 12"/>
      <g stroke="white" fill="none" stroke-width="8">
        <rect width="${courtWidth}" height="${height}"/>
        <path d="M0 ${netY - third}h${courtWidth} M0 ${netY + third}h${courtWidth}"/>
      </g>
    </g>`;

  zones.forEach((row, index) => {
    row.forEach((zone, column) => {
      const away = index < 2;
      if (half) return;
      const position = toSvg({
        x: column * 3 + (away ? 1.5 : 0.35),
        y: [6, 1.5, 0.52, 3.5][index],
      }, away ? 'away' : 'home');
      svg.append(element('text', { ...position, class: away ? 'zone far' : 'zone near' }, zone));
    });
  });

  for (const [name, y] of [['Adversaire', netY / 2], ['Notre équipe', netY * 1.5]]) {
    if (half) continue;
    svg.append(element('text', { class: 'side', transform: `translate(-52 ${y}) rotate(-90)` }, name));
  }

  const net = element('g', { transform: `translate(0 ${netY})`, 'aria-hidden': true });
  net.innerHTML = `
    <rect x="-52" y="-16" width="1004" height="32" fill="#163448" opacity=".42"/>
    <rect x="-52" y="-16" width="1004" height="32" fill="url(#${prefix}mesh)"/>
    <path d="M-52 -16H952 M-52 16H952" stroke="#193548" stroke-width="8"/>
    <path d="M-52 -16H952" stroke="white" stroke-width="6"/>`;
  for (const x of [-52, courtWidth + 52]) {
    net.append(element('rect', { x: x - 12, y: -37, width: 24, height: 74, rx: 7, fill: '#16334c' }));
    net.append(element('rect', { x: x - 7, y: -32, width: 14, height: 12, rx: 3, fill: '#fff' }));
  }
  svg.append(net);

}

/**
 * Draw supplied positions only. The caller handles selection and actions.
 * @param {SVGSVGElement} svg
 * @param {(import('../core/rotation.js').Player & {position:{x:number,y:number}})[]} players
 * @param {Record<string, {label: string, color: string, ink?: string}>} roles
 * @param {{half?:boolean,keys?:string[],zones?:Array,arrows?:Array,target?:object,selectedZone?:string,origin?:object,labels?:Record<string,string>}} [options]
 * @returns {SVGGElement[]} Focusable markers in the input order.
 */
export function drawCourt(svg, players, roles, options = {}) {
  drawSurface(svg, options.half);
  drawOverlays(svg, options);
  if (!options.half) drawZoneButtons(svg);
  if (options.origin) {
    const { x, y } = toSvg({ x: options.origin.x, y: 0 });
    svg.append(element('path', { class: 'attack-source', d: 'M-34 -85H34L0 -29Z',
      transform: `translate(${x} ${y})`, fill: '#db2747', stroke: 'white', 'stroke-width': 5 }));
  }
  return players.map(({ id, number, role, position, blocking, responsibilities }, index) => {
    const { x, y } = toSvg(position);
    const { label, color, ink = 'white' } = roles[role];
    const marker = element('g', {
      transform: `translate(${x} ${y}) scale(${options.half ? 0.78 : 1})`,
      class: 'player', 'data-number': number, 'data-player': id,
      role: 'button', tabindex: 0, 'aria-pressed': false,
      'aria-label': `Numéro ${number}, ${label}`,
    });
    marker.append(
      element('rect', options.half ? { x: -135, y: -95, width: 270, height: 253, fill: 'transparent' } :
        { x: -110, y: -104, width: 220, height: 260, fill: 'transparent' }),
      element('circle', { r: 90, class: 'ring' }),
      element('circle', { r: 74, fill: color, class: 'jersey' }),
      element('text', { y: 1, fill: ink, class: 'number' }, number),
      element('text', { y: 123, class: 'role' }, label),
    );
    if (blocking) {
      marker.classList.add('blocker');
      marker.append(element('path', {
        d: 'M-89 -65V-95H89V-65', fill: 'none', stroke: '#0c2348', 'stroke-width': 17,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      }));
    }
    if (responsibilities) {
      marker.dataset.duties = responsibilities.join(' ');
      const task = options.labels?.[id] ?? (blocking ? label.replace('Central ', 'C. ') : null);
      const width = Math.max(150, (task || label).length * 22 + 24);
      const caption = marker.querySelector('.role');
      marker.insertBefore(element('rect', {
        x: -width / 2, y: 92, width, height: 60, rx: 14, fill: '#fff', opacity: .94,
      }), caption);
      if (task) caption.textContent = task;
    }
    if (options.keys) {
      const key = options.keys[index];
      marker.setAttribute('aria-keyshortcuts', key);
      marker.append(element('rect', { x: 46, y: -99, width: 62, height: 60, rx: 14, fill: 'white', stroke: '#294469', 'stroke-width': 4 }),
        element('text', { x: 77, y: -68, class: 'player-key' }, key));
    }
    svg.append(marker);
    return marker;
  });
}

export const zoneColors = ['#1555b9', '#007554', '#882184', '#873300', '#004e68', '#6238ab'];

function drawOverlays(svg, { zones = [], arrows = [], target, selectedZone }) {
  zones.forEach(({ points, role, playerId }, index) => {
    const polygon = element('polygon', {
      points: points.map(point => {
        const { x, y } = toSvg(point);
        return x + ',' + y;
      }).join(' '),
      fill: zoneColors[index], stroke: zoneColors[index],
      'data-owner': playerId, 'data-zone': role,
      class: 'responsibility' + (selectedZone === role ? ' highlighted' : ''),
    });
    svg.append(polygon);
  });
  const group = element('g', { class: 'paths', 'pointer-events': 'none' });
  for (const { position, destination } of arrows) {
    const start = toSvg(position);
    const end = toSvg(destination);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 84) continue;
    const angle = Math.atan2(dy, dx) * 180 / Math.PI;
    const arrow = element('g', { transform: `translate(${start.x} ${start.y}) rotate(${angle})` });
    arrow.append(
      element('line', { x1: 66, x2: distance - 15, stroke: '#173859', 'stroke-width': 7, 'stroke-dasharray': '16 11' }),
      element('path', { transform: `translate(${distance} 0)`, d: 'M0 0 -29 -16 -25 0 -29 16Z', fill: '#173859' }),
    );
    group.append(arrow);
  }
  if (target) {
    const { x, y } = toSvg(target);
    group.append(
      element('circle', { cx: x, cy: y, r: 30, fill: '#ffffffbb', stroke: '#215ddd', 'stroke-width': 7 }),
      element('circle', { cx: x, cy: y, r: 11, fill: '#215ddd' }),
    );
  }
  svg.append(group);
}

/** @param {SVGSVGElement} svg @param {import('./coordinates.js').Position[]} points */
export function drawVertices(svg, points) {
  points.forEach((point, index) => {
    const { x, y } = toSvg(point);
    const handle = element('g', { class: 'vertex', 'data-vertex': index, transform: `translate(${x} ${y})` });
    handle.append(element('circle', { r: 50, fill: 'transparent' }),
      element('circle', { r: 26, fill: 'white', stroke: '#17243b', 'stroke-width': 5 }),
      element('text', { 'font-size': 30, 'font-weight': 750, fill: '#17243b' }, index + 1));
    svg.append(handle);
  });
}

/** Focusable physical grid. Player markers are drawn last so they retain pointer priority. */
function drawZoneButtons(svg) {
  const edges = [0, 600, 900, 1200, 1800];
  zones.forEach((row, i) => row.forEach((zone, j) => {
    const team = i < 2 ? 'away' : 'home';
    const area = element('rect', {
      x: j * 300 + 5, y: edges[i] + 5, width: 290, height: edges[i + 1] - edges[i] - 10,
      role: 'button', tabindex: 0, 'data-side': team, 'data-zone-number': zone, class: 'zone-button',
      'aria-label': 'Zone ' + zone + (team === 'away' ? ' adverse' : ' de notre équipe'),
    });
    svg.append(area);
  }));
}

/** Reposition only the touch targets. A leader line points to a displaced player's anchor. */
export function alignMarkers(svg, markers, players) {
  const matrix = svg.getScreenCTM();
  if (!matrix || !markers.length) return;
  const scale = Math.hypot(matrix.a, matrix.b);
  if (!scale) return;
  const anchors = players.map(p => toSvg(p.position));
  svg.querySelector('.leaders')?.remove();
  const leaders = element('g', { class: 'leaders', 'pointer-events': 'none' });
  svg.insertBefore(leaders, markers[0]);
  layoutTargets(anchors, scale).forEach(({ x, y, size }, i) => {
    const marker = markers[i];
    marker.setAttribute('transform', 'translate(' + x + ' ' + y + ') scale(' + size + ')');
    const anchor = anchors[i];
    if (Math.hypot(anchor.x - x, anchor.y - y) > 5) {
      leaders.append(element('line', { x1: anchor.x, y1: anchor.y, x2: x, y2: y, stroke: '#173859', 'stroke-width': 7 }),
        element('circle', { cx: anchor.x, cy: anchor.y, r: 14, fill: '#173859', stroke: 'white', 'stroke-width': 5 }));
    }
  });
}

/** Dashed links are schematic, including the link between two displayed jerseys. */
function link(svg, start, end, pass) {
  const dx = end.x - start.x, dy = end.y - start.y;
  const distance = Math.hypot(dx, dy);
  const gap = pass ? 0 : 22;
  if (distance < gap * 2 + 15) return;
  // Keep the head of the schematic pass clear of intervening jerseys.
  let bend = 0;
  if (pass) {
    const centers = [...svg.querySelectorAll('.player')].map(markerCenter);
    const clearance = offset => {
      const x = (start.x + end.x) / 2 - offset * dy / distance;
      const y = (start.y + end.y) / 2 + offset * dx / distance;
      return Math.min(...centers.map(p => Math.hypot(x - p.x, y - p.y)), x + 155, 1055 - x, 1930 - y);
    };
    const up = dx >= 0 ? -1 : 1;
    const offsets = [0, up * 150, -up * 150, up * 225, -up * 225];
    bend = offsets.find(offset => clearance(offset) >= 152) ??
      offsets.reduce((a, b) => clearance(a) > clearance(b) ? a : b);
  }
  const tip = pass ? distance / 2 + 24 : distance - gap;
  const group = element('g', { class: 'sketch', 'pointer-events': 'none',
    transform: 'translate(' + start.x + ' ' + start.y + ') rotate(' + Math.atan2(dy, dx) * 180 / Math.PI + ')' });
  group.append(element('title', {}, pass ? 'Passe schématique' : 'Liaison schématique entre les deux repères'),
    element('path', { d: 'M' + gap + ' 0 Q' + distance / 2 + ' ' + bend * 2 + ' ' + (distance - gap) + ' 0',
      stroke: '#143257', fill: 'none', 'stroke-width': 10, 'stroke-dasharray': '21 11' }),
    element('path', { transform: 'translate(' + tip + ' ' + bend + ')', d: 'M0 0 -48 -28 -40 0 -48 28Z', fill: '#143257' }));
  svg.insertBefore(group, svg.querySelector('.player'));
}

function markerCenter(marker) {
  const matrix = marker.transform.baseVal.getItem(0).matrix;
  return { x: matrix.e, y: matrix.f };
}

/** Precise marks are painted above the players, never moved to a zone centre. */
export function paintZones(svg, marks, pass) {
  svg.querySelectorAll('.ball-mark, .sketch').forEach(mark => mark.remove());
  for (const area of svg.querySelectorAll('.zone-button')) {
    const kind = Object.keys(marks).find(key => marks[key]?.side === area.dataset.side &&
      marks[key].zone === Number(area.dataset.zoneNumber));
    area.dataset.mark = kind ?? '';
    area.setAttribute('aria-pressed', Boolean(kind));
  }
  if (pass) {
    const [start, end] = pass.map(markerCenter);
    link(svg, start, end, true);
  }
  const points = {};
  for (const [kind, point] of Object.entries(marks)) {
    if (!point) continue;
    if (point.x == null) {
      if (point.out) {
        svg.append(element('text', { x: 450, y: point.side === 'away' ? -30 : 1830,
          class: 'ball-mark out-label', 'pointer-events': 'none' }, 'Hors terrain'));
      }
      continue;
    }
    const { x, y } = points[kind] = toSvg(point, point.side);
    const mark = element('g', { class: 'ball-mark ' + kind, transform: 'translate(' + x + ' ' + y + ')',
      'aria-hidden': true, 'pointer-events': 'none' });
    const offset = y < 90 ? 68 : -68;
    const labelX = x > 885 ? -55 : x < 15 ? 55 : 0;
    mark.append(element('circle', { r: 26, stroke: 'white', 'stroke-width': 8 }),
      element('rect', { x: labelX - 55, y: offset - 30, width: 110, height: 60, rx: 18, stroke: 'white', 'stroke-width': 5 }),
      element('text', { x: labelX, y: offset, fill: 'white', 'font-size': 44, 'font-weight': 750 },
        point.out ? 'OUT' : 'Z' + point.zone));
    svg.append(mark);
  }
  if (points.origin && points.destination) link(svg, points.origin, points.destination, false);
}

/** Actual observation or keyboard preview, independent of the tactical player marker. */
export function paintObservation(svg, position, side) {
  svg.querySelector('.observed')?.remove();
  if (!position) return;
  const { x, y } = toSvg(position, side);
  const mark = element('g', { class: 'observed', transform: 'translate(' + x + ' ' + y + ')',
    'pointer-events': 'none', 'aria-hidden': true });
  mark.append(element('circle', { r: 39, fill: '#fff', stroke: '#4c216e', 'stroke-width': 10 }),
    element('path', { d: 'M-25 0H25M0 -25V25', stroke: '#4c216e', 'stroke-width': 11 }),
    element('text', { y: y < 104 ? 77 : -77, fill: '#4c216e', 'font-size': 49, 'font-weight': 800,
      stroke: 'white', 'stroke-width': 10, 'paint-order': 'stroke' }, 'Z' + zoneAt(side, position)));
  svg.append(mark);
}
