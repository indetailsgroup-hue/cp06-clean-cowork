import { ArtifactState, SpecState } from '../../types/state';

/**
 * Gov-04: Canonical Promotion to Production
 * Safely promotes a FROZEN artifact into a RELEASED canonical state.
 */
export function promoteToProduction(artifactId: string, currentState: ArtifactState | SpecState): SpecState {
  if (currentState !== 'FROZEN' && currentState !== 'GATE_PASSED') {
    throw new Error(`Cannot promote artifact ${artifactId} from state ${currentState}. Must be FROZEN or GATE_PASSED.`);
  }
  
  console.log(`Promoting artifact ${artifactId} to Canonical Production (RELEASED).`);
  return 'RELEASED';
}
