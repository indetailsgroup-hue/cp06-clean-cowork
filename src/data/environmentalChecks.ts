export const measurePassFailStatuses = ['pass', 'fail', 'warning', 'na'] as const;

export type MeasurePassFailStatus = typeof measurePassFailStatuses[number];

export const environmentalCheckTypeSuggestions = [
  'atp_swab',
  'sanitation_verification',
  'surface_hygiene',
  'allergen_changeover',
  'temperature_surface',
] as const;

export const environmentalZoneSuggestions = [
  'prep_cold',
  'prep_hot',
  'sauce_room',
  'dispatch_pass',
  'wash_area',
  'storage_chilled',
] as const;

export const environmentalStationSuggestions = [
  'prep_table',
  'cookline',
  'packing_lane',
  'dishwash',
  'chiller',
] as const;

export const defaultEnvironmentalPilotSiteCode = 'BKK-SILOM-01';

function humanizeKey(value: string): string {
  return value
    .split('_')
    .filter((part) => part.length > 0)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(' ');
}

export function getMeasurePassFailLabel(status: MeasurePassFailStatus | string): string {
  switch (status) {
    case 'pass':
      return 'Pass';
    case 'fail':
      return 'Fail';
    case 'warning':
      return 'Warning';
    case 'na':
      return 'N/A';
    default:
      return status;
  }
}

export function requiresEnvironmentalFollowUp(status: MeasurePassFailStatus | string): boolean {
  return status === 'fail' || status === 'warning';
}

export function getEnvironmentalCheckTypeLabel(value: string): string {
  if (value.trim().length === 0) {
    return 'Unknown check type';
  }

  return humanizeKey(value);
}

export function getEnvironmentalZoneLabel(value: string): string {
  if (value.trim().length === 0) {
    return 'Unknown zone';
  }

  return humanizeKey(value);
}

export function getEnvironmentalStationLabel(value: string | null): string {
  if (!value || value.trim().length === 0) {
    return 'No station bound';
  }

  return humanizeKey(value);
}