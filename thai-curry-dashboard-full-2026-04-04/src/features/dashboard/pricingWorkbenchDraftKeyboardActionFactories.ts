import type { PricingEditableField } from './pricingWorkbenchTypes';

export function createFieldKeyDownHandler(
  commitScenarioField: (field: PricingEditableField) => void,
): (field: PricingEditableField, event: React.KeyboardEvent<HTMLInputElement>) => void {
  return (field: PricingEditableField, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitScenarioField(field);
      event.currentTarget.blur();
    }
  };
}

export function createReviewNoteKeyDownHandler(
  commitReviewNote: () => void,
): (event: React.KeyboardEvent<HTMLTextAreaElement>) => void {
  return (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      commitReviewNote();
      event.currentTarget.blur();
    }
  };
}