export type BoundaryCaveatCode =
  | 'NOT_IMPLEMENTATION_AUTHORIZATION'
  | 'NOT_RUNTIME_VERIFIED'
  | 'NOT_PRODUCTION_RELEASE'
  | 'NOT_SCHEMA_APPROVED'
  | 'NOT_API_APPROVED'
  | 'NOT_RLS_APPROVED'
  | 'NOT_HACCP_SOURCE_AUTHORITY'
  | 'NOT_CLINICAL_APPROVAL'
  | 'NOT_FINANCIAL_CLOSE'
  | 'AI_REQUIRES_HUMAN_REVIEW';

export interface BoundaryCaveat {
  code: BoundaryCaveatCode;
  label: string;
  description?: string;
}
