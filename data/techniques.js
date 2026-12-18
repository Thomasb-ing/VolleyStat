// Includes retired values for replaying and displaying existing observations.
import { definitions } from './action-definitions.js';

export const techniques = Object.fromEntries(definitions.map(def =>
  [def.id, { ...def.techniques, ...def.legacyTechniques }]));
