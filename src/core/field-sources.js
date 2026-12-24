import { requireValid } from './rotation.js';

/** @typedef {import('./presets.js').FieldSources} FieldSources */
const sourceNames = ['MANUAL', 'GENERAL', 'INDIVIDUAL', 'CONTEXT', 'DERIVED'];
export const isAutomatic = source => ['GENERAL', 'INDIVIDUAL', 'CONTEXT'].includes(source);

export function validateSources(sources) {
  if (sources === undefined) return;
  requireValid(sources && typeof sources === 'object' && !Array.isArray(sources) &&
    Object.entries(sources).every(([key, source]) => /^[a-z][a-zA-Z]*$/.test(key) && sourceNames.includes(source)),
    'Provenance du geste incorrecte.');
}

/** Manual null is a deliberate override, even if the previous value was already unknown. */
export function manualValue(draft, field, value) {
  return { ...draft, [field]: value, fieldSources: { ...draft.fieldSources, [field]: 'MANUAL' } };
}

/** Convert the draft's actor key and record the origin of observations and calculated fields.
 * Historical events without metadata remain unchanged during replay.
 * @param {object} input @param {object} event @param {object} [previous] */
export function eventSources(input, event, previous) {
  validateSources(input.fieldSources);
  if (!input.fieldSources) return {};
  const sources = { ...input.fieldSources };
  const derived = ['rotationalPosition', 'tacticalRole', 'blockerCount', 'observedZone', 'observedSide', 'landingSide'];
  for (const key of derived) {
    if (event[key] != null) sources[key] = 'DERIVED';
    else delete sources[key];
  }
  for (const key of Object.keys(sources)) {
    if (!Object.hasOwn(event, key)) delete sources[key];
  }
  if (previous) {
    for (const key of Object.keys(event)) {
      if (derived.includes(key) || key === 'contactEventId') continue;
      if (JSON.stringify(previous[key] ?? null) !== JSON.stringify(event[key] ?? null)) sources[key] = 'MANUAL';
    }
  }
  return { fieldSources: sources };
}
