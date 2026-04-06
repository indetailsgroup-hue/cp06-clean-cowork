import type { DashboardToastTone } from './dashboardFeatureTypes';

interface DashboardStatusToastProps {
  message: string;
  tone: DashboardToastTone;
}

function getToastClassName(tone: DashboardToastTone): string {
  if (tone === 'error') {
    return 'border-red-200 bg-red-50 text-red-800';
  }

  if (tone === 'warning') {
    return 'border-amber-200 bg-amber-50 text-amber-800';
  }

  return 'border-emerald-200 bg-emerald-50 text-emerald-800';
}

export function DashboardStatusToast({ message, tone }: DashboardStatusToastProps) {
  return (
    <div className={`sticky top-4 z-20 rounded-2xl border px-4 py-3 text-sm font-bold shadow-sm ${getToastClassName(tone)}`}>
      {message}
    </div>
  );
}