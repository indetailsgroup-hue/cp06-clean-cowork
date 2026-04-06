import type { PricingEditableField } from './pricingWorkbenchTypes';
import type { DraftValuesSetter } from './pricingWorkbenchControllerActionTypes';

export function createDraftChangeHandler(setDraftValues: DraftValuesSetter): (
  field: PricingEditableField,
  value: string,
) => void {
  return (field: PricingEditableField, value: string) => {
    setDraftValues((current) => ({
      ...current,
      [field]: value,
    }));
  };
}

export function createReviewNoteChangeHandler(setDraftValues: DraftValuesSetter): (value: string) => void {
  return (value: string) => {
    setDraftValues((current) => ({
      ...current,
      reviewNote: value,
    }));
  };
}