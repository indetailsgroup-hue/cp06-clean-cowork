import { 
  VerticalId, 
  TcckCoreModuleId, 
  SharedModuleId, 
  MonolithModuleId, 
  OpsModuleId, 
  AiModuleId 
} from '../../types/module';

export const VERTICAL_IDS: Record<VerticalId, VerticalId> = {
  shared: 'shared',
  monolith: 'monolith',
  tcck: 'tcck',
  ops: 'ops',
  ai: 'ai',
  governance: 'governance',
  security: 'security',
  admin: 'admin'
};

export const TCCK_CORE_MODULES: Record<TcckCoreModuleId, TcckCoreModuleId> = {
  A2: 'A2',
  A3: 'A3',
  A11: 'A11',
  A13: 'A13',
  A14: 'A14',
  A16: 'A16'
};

export const SHARED_MODULES: Record<SharedModuleId, SharedModuleId> = {
  workspace: 'workspace',
  governance: 'governance',
  evidence: 'evidence',
  gates: 'gates',
  security: 'security',
  admin: 'admin'
};

export const MONOLITH_MODULES: Record<MonolithModuleId, MonolithModuleId> = {
  monolith_projects: 'monolith_projects',
  monolith_specs: 'monolith_specs',
  monolith_factory_packet: 'monolith_factory_packet'
};

export const OPS_MODULES: Record<OpsModuleId, OpsModuleId> = {
  sales: 'sales',
  expenses: 'expenses',
  reports: 'reports',
  dashboard: 'dashboard'
};

export const AI_MODULES: Record<AiModuleId, AiModuleId> = {
  ai_assistant: 'ai_assistant',
  ai_knowledge: 'ai_knowledge',
  ai_draft_artifacts: 'ai_draft_artifacts'
};
