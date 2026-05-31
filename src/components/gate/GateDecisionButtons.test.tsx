import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { GateDecisionButtons } from './GateDecisionButtons';

describe('GateDecisionButtons', () => {
  it('disables buttons when isSubmitting is true', () => {
    render(<GateDecisionButtons onDecision={vi.fn()} isSubmitting={true} />);
    
    const passButton = screen.getByText('PASS GATE') as HTMLButtonElement;
    expect(passButton.disabled).toBe(true);
  });

  it('changes confirm button text to Processing... when isSubmitting is true', () => {
    const { rerender } = render(<GateDecisionButtons onDecision={vi.fn()} isSubmitting={false} />);
    fireEvent.click(screen.getByText('ACCEPT'));
    
    expect(screen.getByText('Confirm Decision')).toBeDefined();
    
    rerender(<GateDecisionButtons onDecision={vi.fn()} isSubmitting={true} />);
    
    const processingBtn = screen.getByText('Processing...') as HTMLButtonElement;
    expect(processingBtn).toBeDefined();
    expect(processingBtn.disabled).toBe(true);
    
    const textarea = screen.getByPlaceholderText(/Enter reason/i) as HTMLTextAreaElement;
    expect(textarea.disabled).toBe(true);
  });
});
