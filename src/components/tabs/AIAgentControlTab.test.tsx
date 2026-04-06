import { beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { AIAgentControlTab } from './AIAgentControlTab';

describe('AIAgentControlTab', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders the agent registry and control-plane summary cards', () => {
    render(<AIAgentControlTab />);

    expect(screen.getByText(/AI Agents & Control Plane/i)).not.toBeNull();
    expect(screen.getByText(/ศูนย์กลางการ route งานระหว่าง AI agents/i)).not.toBeNull();
    expect(screen.getByText('System Orchestrator')).not.toBeNull();
    expect(screen.getAllByText('start_agent_workflow').length).toBeGreaterThan(0);
    expect(screen.getByText(/Local Workflow Simulator/i)).not.toBeNull();
    expect(screen.getByText(/Local simulator only/i)).not.toBeNull();
  });

  it('switches workflow templates and shows the selected flow details', async () => {
    const user = userEvent.setup();

    render(<AIAgentControlTab />);

    await user.click(screen.getByRole('button', { name: 'Schema Change Request' }));

    expect(screen.getByText(/route งาน schema ไปหา specialist/i)).not.toBeNull();
    expect(screen.getByText(/SQL migration/i)).not.toBeNull();
    expect(screen.getByText(/System Orchestrator -> Schema Orchestrator -> Release QA Reviewer/i)).not.toBeNull();
  });

  it('starts and advances a local workflow simulation with generated runs', async () => {
    const user = userEvent.setup();

    render(<AIAgentControlTab />);

    await user.click(screen.getByRole('button', { name: 'Start Local Workflow' }));

    expect(screen.getAllByText(/Prompt Package Intake/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/workflow นี้ยังไม่มี run ถูก execute/i)).not.toBeNull();

    await user.click(screen.getAllByRole('button', { name: 'Advance Workflow' })[0]!);

    expect(screen.getAllByText(/Knowledge Curator/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/workflow นี้ยังไม่มี run ถูก execute/i)).toBeNull();
    expect(screen.getAllByText(/Output: knowledge_package_candidate/i).length).toBeGreaterThan(0);

    await user.click(screen.getAllByRole('button', { name: 'Advance Workflow' })[0]!);

    expect(screen.getAllByText(/Output: document_draft/i).length).toBeGreaterThan(0);
  });

  it('approves and promotes an override artifact inside the local simulator', async () => {
    const user = userEvent.setup();

    render(<AIAgentControlTab />);

    await user.click(screen.getByRole('button', { name: 'Site Incident Triage' }));
    await user.click(screen.getByRole('button', { name: 'Start Local Workflow' }));

    await user.click(screen.getAllByRole('button', { name: 'Advance Workflow' })[0]!);
    await user.click(screen.getAllByRole('button', { name: 'Advance Workflow' })[0]!);

    const approveButtons = screen.getAllByRole('button', { name: 'Approve Artifact' });
    await user.click(approveButtons[approveButtons.length - 1]!);
    await user.click(screen.getByRole('button', { name: 'Promote to Operational Override Request' }));

    expect(screen.getByText(/Promoted to: operational_override_request/i)).not.toBeNull();
    expect(screen.getByText(/OVR-/i)).not.toBeNull();
    expect(screen.getByText(/Source Artifact:/i)).not.toBeNull();
  });
});