import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GateControlTowerScreen } from './GateControlTowerScreen';
import { useApproveGate } from '../../../hooks/useApproveGate';

// Mock the hook to prevent any real RPC
vi.mock('../../../hooks/useApproveGate', () => ({
  useApproveGate: vi.fn(),
}));

// Mock AppShell to avoid context/provider issues
vi.mock('../../../app/layouts/AppShell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="app-shell">{children}</div>
}));

// Mock FilterBar to avoid extra buttons
vi.mock('../../../components/shell/SavedViewFilterBar', () => ({
  SavedViewFilterBar: () => <div data-testid="saved-view-filter-bar" />
}));

describe('GateControlTowerScreen', () => {
  const mockExecute = vi.fn();

  beforeEach(() => {
    vi.mocked(useApproveGate).mockReturnValue({
      execute: mockExecute,
      isLoading: false,
      result: null,
    });
    mockExecute.mockClear();
  });

  it('renders queue and allows selecting a gate to show GatePanel inline', async () => {
    const { container } = render(<GateControlTowerScreen />);
    
    expect(screen.queryByText('Gate Review')).toBeNull();
    
    // Find the review button in the queue table
    const reviewButton = container.querySelector('td button');
    expect(reviewButton).not.toBeNull();
    fireEvent.click(reviewButton!);
    
    expect(await screen.findByText('Gate Review')).toBeDefined();
    expect(screen.getByText('PASS GATE')).toBeDefined();
  });

  it('removes gate from queue on successful approval', async () => {
    mockExecute.mockResolvedValueOnce({ success: true, message: 'Approved' });
    
    const { container } = render(<GateControlTowerScreen />);
    
    const reviewButton = container.querySelector('td button');
    fireEvent.click(reviewButton!);
    
    expect(await screen.findByText('Gate Review')).toBeDefined();
    
    fireEvent.click(screen.getByText('PASS GATE'));
    fireEvent.change(screen.getByPlaceholderText('PASS GATE'), { target: { value: 'PASS GATE' } });
    fireEvent.click(screen.getByText('Confirm Decision'));
    
    // We expect execute to be called
    await waitFor(() => {
      expect(mockExecute).toHaveBeenCalled();
    });
    
    // The panel should unmount because the gate is removed from the queue
    await waitFor(() => {
      expect(screen.queryByText('Gate Review')).toBeNull();
    });
    
    expect(screen.getByText('Gate queue is empty.')).toBeDefined();
  });
});
