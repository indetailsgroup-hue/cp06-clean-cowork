// src/features/ai-predictive-ordering/components/PredictiveOrderingScreen.tsx
// Top-level composition for the Predictive Ordering feature: the OrderingSessionForm
// generates a session and lifts the new session id into local state; once a session
// exists, the SupplierPOList renders its per-supplier purchase orders for review and
// human-gated submission. A "new session" affordance returns to the form.
// Validates: Requirements 1.6, 2.1, 4.1, 4.5, 8.1, 10.1

import { useState } from 'react';
import { OrderingSessionForm } from './OrderingSessionForm';
import { SupplierPOList } from './SupplierPOList';

interface PredictiveOrderingScreenProps {
  /** Optional initial Site_Code prefilled into the generation form. */
  defaultSiteCode?: string;
}

export function PredictiveOrderingScreen({
  defaultSiteCode,
}: PredictiveOrderingScreenProps) {
  // The id of the most recently generated ordering_session; null shows the form.
  const [sessionId, setSessionId] = useState<string | null>(null);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-bold text-stone-800">สั่งซื้ออัจฉริยะ (Predictive Ordering)</h1>
        <p className="text-sm text-stone-500">
          แปลงพยากรณ์ยอดขายเป็นใบสั่งซื้อต่อซัพพลายเออร์ที่พร้อมตรวจสอบและส่งโดยคน
        </p>
      </div>

      {sessionId ? (
        <div className="flex flex-col gap-4">
          <button
            type="button"
            onClick={() => setSessionId(null)}
            className="self-start rounded-xl border border-[#2D5A27]/30 bg-white px-4 py-2 text-sm font-medium text-[#2D5A27] hover:bg-[#2D5A27]/5 transition-colors"
          >
            + สร้างรอบสั่งซื้อใหม่
          </button>
          <SupplierPOList sessionId={sessionId} />
        </div>
      ) : (
        <OrderingSessionForm
          defaultSiteCode={defaultSiteCode}
          onSessionGenerated={setSessionId}
        />
      )}
    </div>
  );
}
