import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ASSEMBLY_PHASES } from '../../../data/masterSauceScience';
import { MasterSauceTimerRing } from './MasterSauceTimerRing';

describe('MasterSauceTimerRing', () => {
  it('renders the remaining time and active phase for an in-progress timer', () => {
    render(
      <MasterSauceTimerRing
        elapsed={120}
        total={300}
        phases={ASSEMBLY_PHASES}
      />,
    );

    expect(screen.queryByText('3:00')).not.toBeNull();
    expect(screen.queryByText('Phase 2/5')).not.toBeNull();
  });

  it('shows the completed state when elapsed reaches the total duration', () => {
    const { container } = render(
      <MasterSauceTimerRing
        elapsed={300}
        total={300}
        phases={ASSEMBLY_PHASES}
      />,
    );

    const progressRing = container.querySelectorAll('circle')[1];

    expect(screen.queryByText('0:00')).not.toBeNull();
    expect(screen.queryByText('Phase 5/5')).not.toBeNull();
    expect(progressRing?.getAttribute('stroke')).toBe('#ef4444');
  });
});