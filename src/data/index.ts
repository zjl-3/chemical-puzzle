import { ChemistryEngine } from '../core/chemistry/engine';
import type { ChemistryDataset } from '../core/chemistry/types';
import { REACTIONS } from './reactions';
import { REACTION_TYPES } from './reactionTypes';
import { SUBSTANCES } from './substances';

export const CHEMISTRY_DATA: ChemistryDataset = {
  substances: SUBSTANCES,
  reactions: REACTIONS,
  reactionTypes: REACTION_TYPES
};

export function createChemistryEngine(): ChemistryEngine {
  return new ChemistryEngine(CHEMISTRY_DATA);
}
