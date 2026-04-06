import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CP_DATABASE } from '../../../data/masterSauceScience';
import { MasterSauceDetailsColumn } from './MasterSauceDetailsColumn';

describe('MasterSauceDetailsColumn', () => {
  it('renders computed totals, note sections, pounding steps, and critical controls when present', () => {
    render(<MasterSauceDetailsColumn paste={CP_DATABASE['CP-01']} />);

    expect(screen.queryByText('10,000 g')).not.toBeNull();
    expect(screen.queryByText('8,930 g สุทธิ')).not.toBeNull();
    expect(screen.queryByText('Flavor Note Classification')).not.toBeNull();
    expect(screen.queryByText('ขั้นตอนการโขลก (Pounding SOP)')).not.toBeNull();
    expect(screen.queryByText('Critical Control Points (CCPs)')).not.toBeNull();
  });

  it('omits the pounding section when the selected paste has no pounding steps', () => {
    render(<MasterSauceDetailsColumn paste={CP_DATABASE['CP-02']} />);

    expect(screen.queryByText('ขั้นตอนการโขลก (Pounding SOP)')).toBeNull();
    expect(screen.queryByText('Critical Control Points (CCPs)')).not.toBeNull();
  });
});