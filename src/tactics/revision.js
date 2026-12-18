/** Content revision of the displayed plan, independent of player IDs and jerseys.
 * @returns {import('../core/events.js').FormationRef} */
export function formationRef(phase, view, book) {
  if (!view || !book) return { tacticalFormationId: null, tacticalVersion: null };
  const group = book.rotations[view.key];
  const defense = phase === 'defense';
  const plan = defense ? group[view.type].variants[view.variant] : group;
  const path = [book.system, phase, view.key];
  if (defense) path.push(view.type, view.variant);
  return { tacticalFormationId: path.join('/'), tacticalVersion: planVersion(plan, book.version) };
}

export function planVersion(plan, version) {
  // FNV-1a fingerprints the JSON content, since the schema version alone never changes on edit.
  let hash = 2166136261;
  for (const char of JSON.stringify(plan)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return version + '-' + (hash >>> 0).toString(16).padStart(8, '0');
}
