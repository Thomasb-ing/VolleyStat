// Compatibility views for existing consumers. Grade codes keep their original meaning.
import { definitions } from './action-definitions.js';

export const qualityScale = Object.fromEntries(definitions.map(def => [def.id, Object.keys(def.qualities)]));
export const actionOutcomes = Object.fromEntries(definitions.map(def => [def.id, Object.keys(def.outcomes)]));
