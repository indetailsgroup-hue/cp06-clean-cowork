import { beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { buildDs01IntakeDraftBundle, createDefaultDs01IntakeInput } from '../../data/ds01Intake';
import { persistPendingAgentControlPlaneWorkflowJump, loadPendingAgentControlPlaneWorkflowJump } from '../../data/agentControlPlaneNavigation';
import { clearAgentControlPlaneState, persistAgentControlPlaneState, seedDs01IntakeWorkflow } from '../../data/agentControlPlaneStore';
import { AIAgentControlTab } from './AIAgentControlTab';

describe('AIAgentControlTab', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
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

  it('consumes a pending local workflow jump and highlights the seeded local workflow card', async () => {
    const seeded = seedDs01IntakeWorkflow(clearAgentControlPlaneState(), {
      bundle: buildDs01IntakeDraftBundle({
        ...createDefaultDs01IntakeInput(),
        workingTitle: 'Mu Hong Phuket',
      }),
      requestedBy: 'curator@thai-curry.local',
      siteCode: 'BKK-HQ-01',
    });

    persistAgentControlPlaneState(seeded.state);
    persistPendingAgentControlPlaneWorkflowJump({
      scope: 'local',
      workflowCode: seeded.workflow.workflowCode,
    });

    render(<AIAgentControlTab />);

    const workflowCodeLabel = await screen.findByText(seeded.workflow.workflowCode);
    const workflowCard = workflowCodeLabel.closest('article');

    expect(workflowCard?.className).toContain('ring-2');
    expect(loadPendingAgentControlPlaneWorkflowJump()).toBeNull();
  });
});