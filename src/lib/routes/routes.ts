import { RouteDefinition, RouteId } from '../../types/route';

export const ROUTE_IDS: Record<RouteId, RouteId> = {
  home: 'home',
  workspace_overview: 'workspace_overview',
  monolith_projects: 'monolith_projects',
  tcck_ingredients: 'tcck_ingredients',
  ops_sales: 'ops_sales',
  ai_knowledge: 'ai_knowledge',
  governance_gates: 'governance_gates',
  security_posture_candidate: 'security_posture_candidate',
  admin_platform: 'admin_platform'
};

export const ROUTES: Record<RouteId, RouteDefinition> = {
  home: { id: 'home', path: '/home', vertical: 'shared', module: 'workspace', visibility: 'public' },
  workspace_overview: { id: 'workspace_overview', path: '/workspace/overview', vertical: 'shared', module: 'workspace', visibility: 'tenant' },
  monolith_projects: { id: 'monolith_projects', path: '/monolith/projects', vertical: 'monolith', module: 'monolith_projects', visibility: 'tenant' },
  tcck_ingredients: { id: 'tcck_ingredients', path: '/tcck/ingredients', vertical: 'tcck', module: 'A2', visibility: 'tenant' },
  ops_sales: { id: 'ops_sales', path: '/ops/sales', vertical: 'ops', module: 'sales', visibility: 'tenant' },
  ai_knowledge: { id: 'ai_knowledge', path: '/ai/knowledge', vertical: 'ai', module: 'ai_knowledge', visibility: 'tenant' },
  governance_gates: { id: 'governance_gates', path: '/governance/gates', vertical: 'governance', module: 'gates', visibility: 'tenant' },
  security_posture_candidate: { id: 'security_posture_candidate', path: '/security/posture-candidate', vertical: 'security', module: 'security', visibility: 'tenant' },
  admin_platform: { id: 'admin_platform', path: '/admin/platform', vertical: 'admin', module: 'admin', visibility: 'tenant' }
};
