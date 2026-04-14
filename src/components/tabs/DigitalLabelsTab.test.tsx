import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeAppAccessClaims } from '../../data/accessControl';
import * as digitalLabelsBackend from '../../data/digitalLabelsBackend';
import { createDeferred } from '../../test/createDeferred';
import { DigitalLabelsTab } from './DigitalLabelsTab';

describe('DigitalLabelsTab', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the sign-in gate when live auth is required', async () => {
    vi.spyOn(digitalLabelsBackend, 'loadDigitalLabelsBackendSnapshot').mockResolvedValue({
      mode: 'supabase-auth-required',
      sourceLabel: 'Supabase configured',
      detail: 'auth required detail',
      actor: null,
      liveClaims: normalizeAppAccessClaims(),
      liveLabelCount: null,
      configured: true,
    });
    vi.spyOn(digitalLabelsBackend, 'subscribeToDigitalLabelsSessionChanges').mockReturnValue(() => {});

    render(<DigitalLabelsTab />);

    await waitFor(() => {
      expect(screen.getByText(/Sign in to live governance lane/i)).toBeTruthy();
    });

    expect(screen.getByText(/auth required detail/i)).toBeTruthy();
    expect(screen.getByText(/Released labels.*guarded status transitions/i)).toBeTruthy();
  });

  it('renders visible digital label cards when the live session is ready', async () => {
    vi.spyOn(digitalLabelsBackend, 'loadDigitalLabelsBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase digital labels',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        marketScopes: ['th'],
      }),
      liveLabelCount: 1,
      configured: true,
    });
    vi.spyOn(digitalLabelsBackend, 'loadDigitalLabelsLiveSnapshot').mockResolvedValue({
      labels: [
        {
          id: 'label-1',
          labelCode: 'LBL-TH-001',
          packageId: 'package-1',
          releaseProjectionId: 'projection-1',
          hasActiveReleaseProjection: true,
          menuKey: 'gaeng-kiew-wan',
          locale: 'th',
          labelType: 'customer_menu_flag',
          labelStatus: 'released',
          payload: {
            title: 'แกงเขียวหวานไก่',
            allergen_statement: 'soy possible',
            qr_url: 'https://example.com/label.pdf',
          },
          artifactUri: 'https://example.com/artifact.pdf',
          checksumSha256: 'abc123',
          approvedBy: 'qa.release@thai-curry.local',
          approvedAt: '2026-04-08T00:00:00Z',
          releasedAt: '2026-04-08T01:00:00Z',
          supersededByLabelId: null,
          createdAt: '2026-04-08T00:00:00Z',
          updatedAt: '2026-04-08T01:00:00Z',
        },
      ],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(digitalLabelsBackend, 'subscribeToDigitalLabelsSessionChanges').mockReturnValue(() => {});

    render(<DigitalLabelsTab />);

    await waitFor(() => {
      expect(screen.getByText('LBL-TH-001')).toBeTruthy();
    });

    expect(screen.getByText('gaeng-kiew-wan · th')).toBeTruthy();
    expect(screen.getByText(/Visible labels/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Open label asset/i })).toBeTruthy();
  });

  it('blocks release transitions when a linked projection is present but not active', async () => {
    vi.spyOn(digitalLabelsBackend, 'loadDigitalLabelsBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase digital labels',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        marketScopes: ['th'],
      }),
      liveLabelCount: 1,
      configured: true,
    });
    vi.spyOn(digitalLabelsBackend, 'loadDigitalLabelsLiveSnapshot').mockResolvedValue({
      labels: [
        {
          id: 'label-2',
          labelCode: 'LBL-TH-002',
          packageId: 'package-2',
          releaseProjectionId: 'projection-2',
          hasActiveReleaseProjection: false,
          menuKey: 'massaman-gai',
          locale: 'th',
          labelType: 'customer_menu_flag',
          labelStatus: 'approved',
          payload: {
            title: 'มัสมั่นไก่',
          },
          artifactUri: null,
          checksumSha256: 'def456',
          approvedBy: 'qa.release@thai-curry.local',
          approvedAt: '2026-04-08T00:00:00Z',
          releasedAt: null,
          supersededByLabelId: null,
          createdAt: '2026-04-08T00:00:00Z',
          updatedAt: '2026-04-08T01:00:00Z',
        },
      ],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(digitalLabelsBackend, 'subscribeToDigitalLabelsSessionChanges').mockReturnValue(() => {});

    render(<DigitalLabelsTab />);

    await waitFor(() => {
      expect(screen.getByText('LBL-TH-002')).toBeTruthy();
    });

    expect(screen.getByText(/Release projection projection-2 · inactive/i)).toBeTruthy();
    expect(screen.getByText(/Linked release projection is not active yet, so release stays blocked until that projection is activated./i)).toBeTruthy();
    expect(screen.queryByRole('option', { name: /^Released$/i })).toBeNull();
    expect(screen.getByRole('button', { name: /Update label status/i })).toBeTruthy();
  });

  it('shows only released superseding candidates that were hydrated outside the visible label page', async () => {
    vi.spyOn(digitalLabelsBackend, 'loadDigitalLabelsBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase digital labels',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        marketScopes: ['th'],
      }),
      liveLabelCount: 2,
      configured: true,
    });
    vi.spyOn(digitalLabelsBackend, 'loadDigitalLabelsLiveSnapshot').mockResolvedValue({
      labels: [
        {
          id: 'label-3',
          labelCode: 'LBL-TH-003',
          packageId: 'package-3',
          releaseProjectionId: 'projection-3',
          hasActiveReleaseProjection: true,
          menuKey: 'gaeng-phed-neua',
          locale: 'th',
          labelType: 'customer_menu_flag',
          labelStatus: 'released',
          payload: {
            title: 'แกงเผ็ดเนื้อ',
          },
          artifactUri: null,
          checksumSha256: null,
          approvedBy: 'qa.release@thai-curry.local',
          approvedAt: '2026-04-08T00:00:00Z',
          releasedAt: '2026-04-08T01:00:00Z',
          supersededByLabelId: null,
          createdAt: '2026-04-08T00:00:00Z',
          updatedAt: '2026-04-08T01:00:00Z',
        },
      ],
      supersedingCandidatesByLabelId: {
        'label-3': [
          {
            id: 'label-9',
            labelCode: 'LBL-TH-009',
            packageId: 'package-9',
            releaseProjectionId: 'projection-9',
            hasActiveReleaseProjection: false,
            menuKey: 'gaeng-phed-neua',
            locale: 'th',
            labelType: 'customer_menu_flag',
            labelStatus: 'approved',
            payload: { title: 'แกงเผ็ดเนื้อ v2' },
            artifactUri: null,
            checksumSha256: null,
            approvedBy: 'qa.release@thai-curry.local',
            approvedAt: '2026-04-08T00:30:00Z',
            releasedAt: null,
            supersededByLabelId: null,
            createdAt: '2026-04-08T00:30:00Z',
            updatedAt: '2026-04-08T00:45:00Z',
          },
          {
            id: 'label-10',
            labelCode: 'LBL-TH-010',
            packageId: 'package-10',
            releaseProjectionId: 'projection-10',
            hasActiveReleaseProjection: true,
            menuKey: 'gaeng-phed-neua',
            locale: 'th',
            labelType: 'customer_menu_flag',
            labelStatus: 'released',
            payload: { title: 'แกงเผ็ดเนื้อ v3' },
            artifactUri: null,
            checksumSha256: null,
            approvedBy: 'qa.release@thai-curry.local',
            approvedAt: '2026-04-08T00:40:00Z',
            releasedAt: '2026-04-08T00:50:00Z',
            supersededByLabelId: null,
            createdAt: '2026-04-08T00:40:00Z',
            updatedAt: '2026-04-08T00:50:00Z',
          },
        ],
      },
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    vi.spyOn(digitalLabelsBackend, 'subscribeToDigitalLabelsSessionChanges').mockReturnValue(() => {});

    render(<DigitalLabelsTab />);

    await waitFor(() => {
      expect(screen.getByText('LBL-TH-003')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/Next status/i), {
      target: { value: 'superseded' },
    });

    expect(screen.getByLabelText(/Superseding label/i)).toBeTruthy();
    expect(screen.queryByRole('option', { name: /LBL-TH-009 · approved/i })).toBeNull();
    expect(screen.getByRole('option', { name: /LBL-TH-010 · released/i })).toBeTruthy();
  });

  it('submits digital label status updates with the live updatedAt token', async () => {
    const user = userEvent.setup();

    vi.spyOn(digitalLabelsBackend, 'loadDigitalLabelsBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase digital labels',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        marketScopes: ['th'],
      }),
      liveLabelCount: 1,
      configured: true,
    });
    vi.spyOn(digitalLabelsBackend, 'loadDigitalLabelsLiveSnapshot').mockResolvedValue({
      labels: [
        {
          id: 'label-21',
          labelCode: 'LBL-TH-021',
          packageId: 'package-21',
          releaseProjectionId: 'projection-21',
          hasActiveReleaseProjection: true,
          menuKey: 'gaeng-massaman',
          locale: 'th',
          labelType: 'customer_menu_flag',
          labelStatus: 'approved',
          payload: { title: 'แกงมัสมั่น' },
          artifactUri: null,
          checksumSha256: null,
          approvedBy: 'qa.release@thai-curry.local',
          approvedAt: '2026-04-08T00:00:00Z',
          releasedAt: null,
          supersededByLabelId: null,
          createdAt: '2026-04-08T00:00:00Z',
          updatedAt: '2026-04-08T01:00:00Z',
        },
      ],
      error: null,
      fetchedAt: '2026-04-08T01:00:00Z',
    });
    const setDigitalLabelStatusSpy = vi.spyOn(digitalLabelsBackend, 'setDigitalLabelStatus').mockResolvedValue({
      ok: true,
      labelId: 'label-21',
      message: 'Updated digital label status',
    });
    vi.spyOn(digitalLabelsBackend, 'subscribeToDigitalLabelsSessionChanges').mockReturnValue(() => {});

    render(<DigitalLabelsTab />);

    await waitFor(() => {
      expect(screen.getByText('LBL-TH-021')).toBeTruthy();
    });

    await user.selectOptions(screen.getByLabelText(/Next status/i), 'released');
    await user.click(screen.getByRole('button', { name: /Update label status/i }));

    await waitFor(() => {
      expect(setDigitalLabelStatusSpy).toHaveBeenCalledWith({
        input: expect.objectContaining({
          labelId: 'label-21',
          currentStatus: 'approved',
          nextStatus: 'released',
          expectedUpdatedAt: '2026-04-08T01:00:00Z',
        }),
      });
    });
  });

  it('blocks stale transition drafts after refresh until a current live transition is reselected', async () => {
    const user = userEvent.setup();

    vi.spyOn(digitalLabelsBackend, 'loadDigitalLabelsBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase digital labels',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        marketScopes: ['th'],
      }),
      liveLabelCount: 1,
      configured: true,
    });
    const loadLiveSnapshotSpy = vi.spyOn(digitalLabelsBackend, 'loadDigitalLabelsLiveSnapshot')
      .mockResolvedValueOnce({
        labels: [
          {
            id: 'label-20',
            labelCode: 'LBL-TH-020',
            packageId: 'package-20',
            releaseProjectionId: 'projection-20',
            hasActiveReleaseProjection: true,
            menuKey: 'gaeng-massaman',
            locale: 'th',
            labelType: 'customer_menu_flag',
            labelStatus: 'approved',
            payload: { title: 'แกงมัสมั่น' },
            artifactUri: null,
            checksumSha256: null,
            approvedBy: 'qa.release@thai-curry.local',
            approvedAt: '2026-04-08T00:00:00Z',
            releasedAt: null,
            supersededByLabelId: null,
            createdAt: '2026-04-08T00:00:00Z',
            updatedAt: '2026-04-08T01:00:00Z',
          },
        ],
        error: null,
        fetchedAt: '2026-04-08T01:00:00Z',
      })
      .mockResolvedValueOnce({
        labels: [
          {
            id: 'label-20',
            labelCode: 'LBL-TH-020',
            packageId: 'package-20',
            releaseProjectionId: 'projection-20',
            hasActiveReleaseProjection: true,
            menuKey: 'gaeng-massaman',
            locale: 'th',
            labelType: 'customer_menu_flag',
            labelStatus: 'released',
            payload: { title: 'แกงมัสมั่น' },
            artifactUri: null,
            checksumSha256: null,
            approvedBy: 'qa.release@thai-curry.local',
            approvedAt: '2026-04-08T00:00:00Z',
            releasedAt: '2026-04-08T02:00:00Z',
            supersededByLabelId: null,
            createdAt: '2026-04-08T00:00:00Z',
            updatedAt: '2026-04-08T02:00:00Z',
          },
        ],
        error: null,
        fetchedAt: '2026-04-08T02:00:00Z',
      });
    const setDigitalLabelStatusSpy = vi.spyOn(digitalLabelsBackend, 'setDigitalLabelStatus').mockResolvedValue({
      ok: true,
      labelId: 'label-20',
      message: 'Updated digital label status',
    });
    vi.spyOn(digitalLabelsBackend, 'subscribeToDigitalLabelsSessionChanges').mockReturnValue(() => {});

    render(<DigitalLabelsTab />);

    await waitFor(() => {
      expect(screen.getByText('LBL-TH-020')).toBeTruthy();
    });

    await user.selectOptions(screen.getByLabelText(/Next status/i), 'retired');
    await user.selectOptions(screen.getByLabelText(/Next status/i), 'released');

    await user.click(screen.getByRole('button', { name: /Refresh live state/i }));

    await waitFor(() => {
      expect(loadLiveSnapshotSpy).toHaveBeenCalledTimes(2);
    });

    const nextStatusSelect = screen.getByLabelText(/Next status/i) as HTMLSelectElement;
    const updateButton = screen.getByRole('button', { name: /Review current transition/i }) as HTMLButtonElement;

    expect(nextStatusSelect.value).toBe('');
    expect(updateButton.disabled).toBe(true);
    expect(screen.getByText(/Live digital label state changed after refresh. Choose a current transition before submitting./i)).toBeTruthy();
    expect(setDigitalLabelStatusSpy).not.toHaveBeenCalled();
  });

  it('keeps the newest live snapshot when an earlier refresh resolves later', async () => {
    const firstLiveSnapshot = createDeferred<Awaited<ReturnType<typeof digitalLabelsBackend.loadDigitalLabelsLiveSnapshot>>>();
    const secondLiveSnapshot = createDeferred<Awaited<ReturnType<typeof digitalLabelsBackend.loadDigitalLabelsLiveSnapshot>>>();
    let handleSessionChange: ((change: digitalLabelsBackend.DigitalLabelsSessionChange) => void) | null = null;

    vi.spyOn(digitalLabelsBackend, 'loadDigitalLabelsBackendSnapshot').mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase digital labels',
      detail: 'ready detail',
      actor: 'qa.release@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['qa_release'],
        workspaceAudiences: ['central'],
        marketScopes: ['th'],
      }),
      liveLabelCount: 1,
      configured: true,
    });
    const loadLiveSnapshotSpy = vi.spyOn(digitalLabelsBackend, 'loadDigitalLabelsLiveSnapshot')
      .mockImplementationOnce(() => firstLiveSnapshot.promise)
      .mockImplementationOnce(() => secondLiveSnapshot.promise);
    vi.spyOn(digitalLabelsBackend, 'subscribeToDigitalLabelsSessionChanges').mockImplementation(({ onChange }) => {
      handleSessionChange = onChange;
      return () => {};
    });

    render(<DigitalLabelsTab />);

    await waitFor(() => {
      expect(handleSessionChange).not.toBeNull();
      expect(loadLiveSnapshotSpy).toHaveBeenCalledTimes(1);
    });

    act(() => {
      handleSessionChange?.({ event: 'SIGNED_IN', actor: null, hasSession: true });
    });

    await waitFor(() => {
      expect(loadLiveSnapshotSpy).toHaveBeenCalledTimes(2);
    });

    act(() => {
      secondLiveSnapshot.resolve({
        labels: [
          {
            id: 'label-new',
            labelCode: 'LBL-TH-NEW',
            packageId: 'package-new',
            releaseProjectionId: 'projection-new',
            hasActiveReleaseProjection: true,
            menuKey: 'gaeng-daeng',
            locale: 'th',
            labelType: 'customer_menu_flag',
            labelStatus: 'released',
            payload: { title: 'แกงแดง' },
            artifactUri: null,
            checksumSha256: null,
            approvedBy: 'qa.release@thai-curry.local',
            approvedAt: '2026-04-08T01:00:00Z',
            releasedAt: '2026-04-08T02:00:00Z',
            supersededByLabelId: null,
            createdAt: '2026-04-08T01:00:00Z',
            updatedAt: '2026-04-08T02:00:00Z',
          },
        ],
        error: null,
        fetchedAt: '2026-04-08T02:00:00Z',
      });
    });

    expect(await screen.findByText('LBL-TH-NEW')).toBeTruthy();

    act(() => {
      firstLiveSnapshot.resolve({
        labels: [
          {
            id: 'label-old',
            labelCode: 'LBL-TH-OLD',
            packageId: 'package-old',
            releaseProjectionId: 'projection-old',
            hasActiveReleaseProjection: true,
            menuKey: 'gaeng-kiew-wan',
            locale: 'th',
            labelType: 'customer_menu_flag',
            labelStatus: 'approved',
            payload: { title: 'แกงเขียวหวาน' },
            artifactUri: null,
            checksumSha256: null,
            approvedBy: 'qa.release@thai-curry.local',
            approvedAt: '2026-04-08T00:00:00Z',
            releasedAt: null,
            supersededByLabelId: null,
            createdAt: '2026-04-08T00:00:00Z',
            updatedAt: '2026-04-08T01:00:00Z',
          },
        ],
        error: null,
        fetchedAt: '2026-04-08T01:00:00Z',
      });
    });

    await waitFor(() => {
      expect(screen.getByText('LBL-TH-NEW')).toBeTruthy();
    });
    expect(screen.queryByText('LBL-TH-OLD')).toBeNull();
  });
});