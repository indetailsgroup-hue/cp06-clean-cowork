import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppHeader } from './AppHeader';

describe('AppHeader', () => {
  it('switches workspace mode and prefetches the create modal on hover and focus, then opens it on click', async () => {
    const user = userEvent.setup();
    const onCreateRestorePoint = vi.fn();
    const onDeleteHistoryEntry = vi.fn();
    const onExportSnapshot = vi.fn();
    const onImportSnapshot = vi.fn();
    const onPrefetchCreateModal = vi.fn();
    const onOpenCreateModal = vi.fn();
    const onCompareHistoryEntryWithCurrent = vi.fn();
    const onCompareHistoryEntries = vi.fn();
    const onRenameHistoryEntry = vi.fn(() => true);
    const onRestoreHistoryEntry = vi.fn();
    const onRestoreSeedData = vi.fn();
    const onWorkspaceAudienceChange = vi.fn();

    render(
      <AppHeader
        title="ฐานข้อมูลเมนู"
        workspaceAudience="central"
        workspaceAudienceLabel="ครัวกลาง"
        activeTab="menu"
        isSupplierSyncing={false}
        canCreateRecord
        hasLocalDraft={false}
        localDraftSavedAt={null}
        localHistoryTotalCount={0}
        localHistoryEntries={[]}
        localTransferStatusMessage={null}
        localTransferStatusTone="info"
        onWorkspaceAudienceChange={onWorkspaceAudienceChange}
        onSupplierSync={vi.fn()}
        onCreateRestorePoint={onCreateRestorePoint}
        onRenameHistoryEntry={onRenameHistoryEntry}
        onDeleteHistoryEntry={onDeleteHistoryEntry}
        onExportSnapshot={onExportSnapshot}
        onImportSnapshot={onImportSnapshot}
        onCompareHistoryEntryWithCurrent={onCompareHistoryEntryWithCurrent}
        onCompareHistoryEntries={onCompareHistoryEntries}
        onRestoreHistoryEntry={onRestoreHistoryEntry}
        onRestoreSeedData={onRestoreSeedData}
        onOpenCreateModal={onOpenCreateModal}
        onPrefetchCreateModal={onPrefetchCreateModal}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'ครัวสาขา' }));

    const createButton = screen.getByRole('button', { name: /เพิ่มข้อมูล/i });

    await user.hover(createButton);
    createButton.focus();
    await user.click(createButton);

    expect(onWorkspaceAudienceChange).toHaveBeenCalledWith('branch');
    expect(onPrefetchCreateModal).toHaveBeenCalledTimes(2);
    expect(onOpenCreateModal).toHaveBeenCalledTimes(1);
    expect(onCreateRestorePoint).not.toHaveBeenCalled();
    expect(onDeleteHistoryEntry).not.toHaveBeenCalled();
    expect(onExportSnapshot).not.toHaveBeenCalled();
    expect(onImportSnapshot).not.toHaveBeenCalled();
    expect(onCompareHistoryEntryWithCurrent).not.toHaveBeenCalled();
    expect(onCompareHistoryEntries).not.toHaveBeenCalled();
    expect(onRenameHistoryEntry).not.toHaveBeenCalled();
    expect(onRestoreHistoryEntry).not.toHaveBeenCalled();
    expect(onRestoreSeedData).not.toHaveBeenCalled();
  });

  it('toggles the mobile navigation button when the shell provides a handler', async () => {
    const user = userEvent.setup();
    const onToggleSidebar = vi.fn();

    render(
      <AppHeader
        title="ภาพรวมระบบ"
        workspaceAudience="central"
        workspaceAudienceLabel="ครัวกลาง"
        activeTab="dashboard"
        isSupplierSyncing={false}
        canCreateRecord={false}
        hasLocalDraft={false}
        localDraftSavedAt={null}
        localHistoryTotalCount={0}
        localHistoryEntries={[]}
        localTransferStatusMessage={null}
        localTransferStatusTone="info"
        onWorkspaceAudienceChange={vi.fn()}
        onSupplierSync={vi.fn()}
        onCreateRestorePoint={vi.fn()}
        onRenameHistoryEntry={vi.fn(() => true)}
        onDeleteHistoryEntry={vi.fn()}
        onExportSnapshot={vi.fn()}
        onImportSnapshot={vi.fn()}
        onCompareHistoryEntryWithCurrent={vi.fn()}
        onCompareHistoryEntries={vi.fn()}
        onRestoreHistoryEntry={vi.fn()}
        onRestoreSeedData={vi.fn()}
        onOpenCreateModal={vi.fn()}
        isMobileSidebarOpen={false}
        onToggleSidebar={onToggleSidebar}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'เปิดเมนูนำทาง' }));

    expect(onToggleSidebar).toHaveBeenCalledTimes(1);
  });

  it('shows restore-point actions and handles rename delete import export restore callbacks', async () => {
    const user = userEvent.setup();
    const onCreateRestorePoint = vi.fn();
    const onDeleteHistoryEntry = vi.fn();
    const onExportSnapshot = vi.fn();
    const onImportSnapshot = vi.fn();
    const onCompareHistoryEntryWithCurrent = vi.fn();
    const onCompareHistoryEntries = vi.fn();
    const onRenameHistoryEntry = vi.fn(() => true);
    const onRestoreHistoryEntry = vi.fn();
    const onRestoreSeedData = vi.fn();

    render(
      <AppHeader
        title="ฐานข้อมูลวัตถุดิบ"
        workspaceAudience="central"
        workspaceAudienceLabel="ครัวกลาง"
        activeTab="ingredients"
        isSupplierSyncing={false}
        canCreateRecord={false}
        hasLocalDraft
        localDraftSavedAt="2026-04-07T03:15:00.000Z"
        localHistoryTotalCount={2}
        localHistoryEntries={[
          {
            id: 'history-1',
            label: 'ก่อนนำเข้า branch-ops.json',
            savedAt: '2026-04-07T02:45:00.000Z',
            sourceLabel: 'ก่อนนำเข้า',
            matchesCurrent: false,
            differenceLabel: 'ต่างจากปัจจุบัน 1 ตาราง',
            differenceDetail: 'เพิ่ม 0 · แก้ไข 1 · ลบ 0',
          },
          {
            id: 'history-2',
            label: 'Restore point ปัจจุบัน',
            savedAt: '2026-04-07T03:10:00.000Z',
            sourceLabel: 'บันทึกเอง',
            matchesCurrent: true,
            differenceLabel: 'ตรงกับปัจจุบัน',
            differenceDetail: 'ไม่มีรายการที่ต่างจากข้อมูลใน browser นี้',
          },
        ]}
        localTransferStatusMessage="นำเข้า branch-ops.json สำเร็จแล้ว"
        localTransferStatusTone="success"
        onWorkspaceAudienceChange={vi.fn()}
        onSupplierSync={vi.fn()}
        onCreateRestorePoint={onCreateRestorePoint}
        onRenameHistoryEntry={onRenameHistoryEntry}
        onDeleteHistoryEntry={onDeleteHistoryEntry}
        onExportSnapshot={onExportSnapshot}
        onImportSnapshot={onImportSnapshot}
        onCompareHistoryEntryWithCurrent={onCompareHistoryEntryWithCurrent}
        onCompareHistoryEntries={onCompareHistoryEntries}
        onRestoreHistoryEntry={onRestoreHistoryEntry}
        onRestoreSeedData={onRestoreSeedData}
        onOpenCreateModal={vi.fn()}
      />,
    );

    expect(screen.getByText('บันทึกข้อมูลไว้ใน browser นี้แล้ว')).toBeTruthy();
    expect(screen.getByText('นำเข้า branch-ops.json สำเร็จแล้ว')).toBeTruthy();
    expect(screen.getByText('ทั้งหมด 2 รายการ')).toBeTruthy();
    expect(screen.getByText('เรียงตามความต่างจากสถานะปัจจุบัน')).toBeTruthy();
    expect(screen.getByText('ก่อนนำเข้า branch-ops.json')).toBeTruthy();
    expect(screen.getByText('Restore point ปัจจุบัน')).toBeTruthy();
    expect(screen.getByText('ต่างจากปัจจุบัน 1 ตาราง')).toBeTruthy();
    expect(screen.getAllByText('ตรงกับปัจจุบัน')).toHaveLength(2);
    expect((screen.getByRole('button', { name: /Restore point ปัจจุบัน ตรงกับสถานะปัจจุบันอยู่แล้ว/i }) as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: /แก้ชื่อ ก่อนนำเข้า branch-ops.json/i }));
    await user.clear(screen.getByRole('textbox', { name: /ชื่อ restore point ก่อนนำเข้า branch-ops.json/i }));
    await user.type(screen.getByRole('textbox', { name: /ชื่อ restore point ก่อนนำเข้า branch-ops.json/i }), 'restore point HQ');
    await user.click(screen.getByRole('button', { name: /บันทึกชื่อ ก่อนนำเข้า branch-ops.json/i }));
    await user.click(screen.getByRole('button', { name: /เปรียบเทียบ ก่อนนำเข้า branch-ops.json กับสถานะปัจจุบัน/i }));
    await user.click(screen.getByRole('button', { name: /เลือก Restore point ปัจจุบัน เป็นฐานเปรียบเทียบ/i }));
    expect(screen.getByText(/ฐานเปรียบเทียบ: Restore point ปัจจุบัน/i)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /เปรียบเทียบ ก่อนนำเข้า branch-ops.json กับ Restore point ปัจจุบัน/i }));
    await user.click(screen.getByRole('button', { name: /บันทึกจุดคืนค่า/i }));
    await user.click(screen.getByRole('button', { name: /ส่งออก JSON/i }));
    await user.upload(
      screen.getByTestId('app-collections-import-input'),
      new File(['{"version":1,"savedAt":"2026-04-07T03:15:00.000Z","collections":{}}'], 'branch-ops.json', {
        type: 'application/json',
      }),
    );
    await user.click(screen.getByRole('button', { name: /เรียกคืน ก่อนนำเข้า branch-ops.json/i }));
    await user.click(screen.getByRole('button', { name: /ลบ ก่อนนำเข้า branch-ops.json/i }));
    await user.click(screen.getByRole('button', { name: /ยืนยันลบ ก่อนนำเข้า branch-ops.json/i }));

    await user.click(screen.getByRole('button', { name: /คืนค่าเริ่มต้น/i }));

    expect(onCreateRestorePoint).toHaveBeenCalledTimes(1);
  expect(onCompareHistoryEntryWithCurrent).toHaveBeenCalledWith('history-1');
    expect(onCompareHistoryEntries).toHaveBeenCalledWith('history-2', 'history-1');
    expect(onRenameHistoryEntry).toHaveBeenCalledWith('history-1', 'restore point HQ');
    expect(onDeleteHistoryEntry).toHaveBeenCalledWith('history-1');
    expect(onExportSnapshot).toHaveBeenCalledTimes(1);
    expect(onImportSnapshot).toHaveBeenCalledTimes(1);
    expect(onRestoreHistoryEntry).toHaveBeenCalledWith('history-1');
    expect(onRestoreSeedData).toHaveBeenCalledTimes(1);
  });

  it('shows the top 3 restore points by default and can expand to the full history list', async () => {
    const user = userEvent.setup();

    render(
      <AppHeader
        title="ฐานข้อมูลวัตถุดิบ"
        workspaceAudience="central"
        workspaceAudienceLabel="ครัวกลาง"
        activeTab="ingredients"
        isSupplierSyncing={false}
        canCreateRecord={false}
        hasLocalDraft
        localDraftSavedAt="2026-04-07T03:15:00.000Z"
        localHistoryTotalCount={4}
        localHistoryEntries={[
          {
            id: 'history-1',
            label: 'ก่อนนำเข้า branch-ops.json',
            savedAt: '2026-04-07T03:25:00.000Z',
            sourceLabel: 'ก่อนนำเข้า',
            matchesCurrent: false,
            differenceLabel: 'ต่างจากปัจจุบัน 2 ตาราง',
            differenceDetail: 'เพิ่ม 1 · แก้ไข 1 · ลบ 0',
          },
          {
            id: 'history-2',
            label: 'ก่อนปรับสูตรแกงเขียวหวาน',
            savedAt: '2026-04-07T03:20:00.000Z',
            sourceLabel: 'บันทึกเอง',
            matchesCurrent: false,
            differenceLabel: 'ต่างจากปัจจุบัน 1 ตาราง',
            differenceDetail: 'เพิ่ม 0 · แก้ไข 2 · ลบ 0',
          },
          {
            id: 'history-3',
            label: 'Restore point ปัจจุบัน',
            savedAt: '2026-04-07T03:10:00.000Z',
            sourceLabel: 'บันทึกเอง',
            matchesCurrent: true,
            differenceLabel: 'ตรงกับปัจจุบัน',
            differenceDetail: 'ไม่มีรายการที่ต่างจากข้อมูลใน browser นี้',
          },
          {
            id: 'history-4',
            label: 'Restore point สำรองเมื่อคืน',
            savedAt: '2026-04-06T21:00:00.000Z',
            sourceLabel: 'ก่อนเรียกคืน',
            matchesCurrent: true,
            differenceLabel: 'ตรงกับปัจจุบัน',
            differenceDetail: 'ไม่มีรายการที่ต่างจากข้อมูลใน browser นี้',
          },
        ]}
        localTransferStatusMessage={null}
        localTransferStatusTone="info"
        onWorkspaceAudienceChange={vi.fn()}
        onSupplierSync={vi.fn()}
        onCreateRestorePoint={vi.fn()}
        onRenameHistoryEntry={vi.fn(() => true)}
        onDeleteHistoryEntry={vi.fn()}
        onExportSnapshot={vi.fn()}
        onImportSnapshot={vi.fn()}
        onCompareHistoryEntryWithCurrent={vi.fn()}
        onCompareHistoryEntries={vi.fn()}
        onRestoreHistoryEntry={vi.fn()}
        onRestoreSeedData={vi.fn()}
        onOpenCreateModal={vi.fn()}
      />,
    );

    expect(screen.getByText('แสดง 3 จาก 4 รายการ')).toBeTruthy();
    expect(screen.getByText('ซ่อนอยู่อีก 1 รายการ')).toBeTruthy();
    expect(screen.queryByText('Restore point สำรองเมื่อคืน')).toBeNull();

    await user.click(screen.getByRole('button', { name: /ดู restore point ทั้งหมด 4 รายการ/i }));

    expect(screen.getByText('ทั้งหมด 4 รายการ')).toBeTruthy();
    expect(screen.getByText('Restore point สำรองเมื่อคืน')).toBeTruthy();
    expect(screen.getByText('กำลังแสดง restore point ทั้งหมดตามลำดับความต่าง')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /ย่อ restore point ให้เหลือ 3 รายการ/i }));

    expect(screen.getByText('แสดง 3 จาก 4 รายการ')).toBeTruthy();
    expect(screen.queryByText('Restore point สำรองเมื่อคืน')).toBeNull();
  });
});