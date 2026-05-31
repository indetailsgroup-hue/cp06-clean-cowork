export type VerticalId =
  | 'shared'
  | 'monolith'
  | 'tcck'
  | 'ops'
  | 'ai'
  | 'governance'
  | 'security'
  | 'admin';

export type TcckCoreModuleId = 'A2' | 'A3' | 'A11' | 'A13' | 'A14' | 'A16';

export type SharedModuleId =
  | 'workspace'
  | 'governance'
  | 'evidence'
  | 'gates'
  | 'security'
  | 'admin';

export type MonolithModuleId =
  | 'monolith_projects'
  | 'monolith_specs'
  | 'monolith_factory_packet';

export type OpsModuleId =
  | 'sales'
  | 'expenses'
  | 'reports'
  | 'dashboard';

export type AiModuleId =
  | 'ai_assistant'
  | 'ai_knowledge'
  | 'ai_draft_artifacts';

export type ModuleId =
  | TcckCoreModuleId
  | SharedModuleId
  | MonolithModuleId
  | OpsModuleId
  | AiModuleId;

export type WorkspaceId = string;

export type SiteId = string;
