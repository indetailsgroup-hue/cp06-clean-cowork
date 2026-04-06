export type PricingApprovalStatus = 'draft' | 'review' | 'approved';

export type PricingAuditAction = 'created' | 'imported' | 'status-changed' | 'note-updated' | 'field-updated';

export interface PricingAuditEntry {
  id: string;
  action: PricingAuditAction;
  message: string;
  createdAt: string;
  actorName: string;
}

export interface PricingScenario {
  cpId: string;
  rawCost: number | null;
  sellingPrice: number | null;
  portionSizeG: number | null;
  approvalStatus: PricingApprovalStatus;
  reviewNote: string;
  reviewedAt: string | null;
  history: PricingAuditEntry[];
}

export type PricingScenarioMap = Record<string, PricingScenario>;