import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GatePanel } from './GatePanel';
import { useApproveGate } from '../../hooks/useApproveGate';

vi.mock('../../hooks/useApproveGate', () => ({
  useApproveGate: vi.fn(),
}));

const mockGate: any = {
  id: 'gate-123',
  artifactId: 'artifact-456',
  gateType: 'recipe',
  currentState: 'PENDING',
  requiredEvidence: [],
  attachedEvidence: [],
};

describe('GatePanel', () => {
  const mockExecute = vi.fn();

  beforeEach(() => {
    vi.mocked(useApproveGate).mockReturnValue({
      execute: mockExecute,
      isLoading: false,
      result: null,
    });
  });

  it('renders inline info message when non-PASS action is selected', async () => {
    render(<GatePanel gate={mockGate} userLevel="L4" />);
    
    fireEvent.click(screen.getByText('ACCEPT'));
    fireEvent.click(screen.getByText('Confirm Decision'));
    
    expect(await screen.findByText('Action "ACCEPT" is not implemented in FE-10B.')).toBeDefined();
    
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('renders inline success message when PASS is successful', async () => {
    mockExecute.mockResolvedValueOnce({ success: true, message: 'Gate approved.' });
    const onApprovalSuccess = vi.fn();

    render(<GatePanel gate={mockGate} userLevel="L4" onApprovalSuccess={onApprovalSuccess} />);
    
    fireEvent.click(screen.getByText('PASS GATE'));
    fireEvent.change(screen.getByPlaceholderText('PASS GATE'), { target: { value: 'PASS GATE' } });
    fireEvent.click(screen.getByText('Confirm Decision'));
    
    expect(await screen.findByText('Gate approved.')).toBeDefined();
    expect(mockExecute).toHaveBeenCalledWith({ gateId: 'gate-123', artifactId: 'artifact-456' });
    expect(onApprovalSuccess).toHaveBeenCalled();
  });

  it('renders inline error message when PASS fails', async () => {
    mockExecute.mockResolvedValueOnce({ success: false, message: 'Unauthorized actor.' });
    const onApprovalSuccess = vi.fn();

    render(<GatePanel gate={mockGate} userLevel="L4" onApprovalSuccess={onApprovalSuccess} />);
    
    fireEvent.click(screen.getByText('PASS GATE'));
    fireEvent.change(screen.getByPlaceholderText('PASS GATE'), { target: { value: 'PASS GATE' } });
    fireEvent.click(screen.getByText('Confirm Decision'));
    
    expect(await screen.findByText('Unauthorized actor.')).toBeDefined();
    expect(mockExecute).toHaveBeenCalled();
    expect(onApprovalSuccess).not.toHaveBeenCalled();
  });
});
