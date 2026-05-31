import React from 'react';
import { createRoot } from 'react-dom/client';

import { SensoryPanelResultsTab } from '../../src/components/tabs/SensoryPanelResultsTab';

export async function mountSensoryTabHarness(result: unknown | null): Promise<void> {
  document.body.innerHTML = '<div id="sensory-root"></div>';

  const root = createRoot(document.getElementById('sensory-root')!);
  root.render(<SensoryPanelResultsTab result={result} />);

  (window as unknown as { __sensoryHarnessMounted?: boolean }).__sensoryHarnessMounted = true;
}