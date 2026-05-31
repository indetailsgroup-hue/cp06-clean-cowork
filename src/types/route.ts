import { VerticalId, ModuleId } from './module';
import { FeatureVisibility } from './feature';
import { Capability } from './user';

export type RouteId =
  | 'home'
  | 'workspace_overview'
  | 'monolith_projects'
  | 'tcck_ingredients'
  | 'ops_sales'
  | 'ai_knowledge'
  | 'governance_gates'
  | 'security_posture_candidate'
  | 'admin_platform';

export interface RouteDefinition {
  id: RouteId;
  path: string;
  vertical: VerticalId;
  module: ModuleId;
  visibility: FeatureVisibility;
  requiredCapabilities?: Capability[];
}
