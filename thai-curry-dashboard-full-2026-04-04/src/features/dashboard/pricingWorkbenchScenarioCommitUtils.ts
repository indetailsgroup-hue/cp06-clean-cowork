import { appendAuditEntry, createAuditEntry } from '../../lib/pricing';
import type { PricingApprovalStatus, PricingScenario } from '../../types/pricing';
import type { PricingDraftValues, PricingEditableField } from './pricingWorkbenchTypes';
import { formatAuditFieldValue, getFieldLabel } from './pricingWorkbenchUtils';
import type { FieldCommitResult, ScenarioUpdateResult } from './pricingWorkbenchScenarioMutationTypes';

export function buildPricingFieldCommitResult({
  actorName,
  draftValues,
  field,
  scenario,
}: {
  actorName: string;
  draftValues: PricingDraftValues;
  field: PricingEditableField;
  scenario: PricingScenario;
}): FieldCommitResult {
  const rawValue = draftValues[field].trim();
  const parsedValue = rawValue === '' ? null : Number(rawValue);

  if (parsedValue !== null && Number.isNaN(parsedValue)) {
    return {
      draftResetValue: scenario[field]?.toString() ?? '',
      nextScenario: null,
      status: {
        message: `ค่ายังไม่ถูกบันทึก: ${getFieldLabel(field)} ไม่ใช่ตัวเลขที่ถูกต้อง`,
        tone: 'warning',
      },
    };
  }

  const previousValue = scenario[field];
  const nextValue = parsedValue;

  if (previousValue === nextValue) {
    return { nextScenario: null };
  }

  return {
    nextScenario: appendAuditEntry(
      {
        ...scenario,
        [field]: nextValue,
      },
      createAuditEntry(
        'field-updated',
        `แก้ ${getFieldLabel(field)} จาก ${formatAuditFieldValue(field, previousValue)} เป็น ${formatAuditFieldValue(field, nextValue)}`,
        actorName,
      ),
    ),
    status: {
      message: `บันทึก ${getFieldLabel(field)} แล้ว`,
      tone: 'success',
    },
  };
}

export function buildReviewNoteCommitResult({
  actorName,
  nextValue,
  scenario,
}: {
  actorName: string;
  nextValue: string;
  scenario: PricingScenario;
}): ScenarioUpdateResult {
  if (nextValue === scenario.reviewNote) {
    return { nextScenario: null };
  }

  return {
    nextScenario: appendAuditEntry(
      {
        ...scenario,
        reviewNote: nextValue,
      },
      createAuditEntry('note-updated', 'อัปเดตหมายเหตุการ review', actorName),
    ),
    status: {
      message: 'บันทึกหมายเหตุการ review แล้ว',
      tone: 'success',
    },
  };
}