import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppCollectionsPreviewModal } from './AppCollectionsPreviewModal';

describe('AppCollectionsPreviewModal', () => {
  it('renders the diff summary and wires cancel and confirm actions', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onConfirm = vi.fn();

    render(
      <AppCollectionsPreviewModal
        isOpen
        title="ตรวจสอบก่อนนำเข้า branch-ops.json"
        description="จะเขียนทับข้อมูล operational ใน browser นี้"
        confirmLabel="นำเข้าข้อมูล"
        savedAt="2026-04-07T08:00:00.000Z"
        ingredientTaxonomyComparison={{
          tone: 'warning',
          summary: 'snapshot นี้สร้างจาก Runtime source · active release projection · Projection ingredient-taxonomy-v2 แต่ session ปัจจุบันใช้ Runtime source · local fallback bundle',
          snapshotMetadata: {
            status: 'release-projection',
            runtimeSourceLabel: 'Runtime source · active release projection',
            projectionId: 'ingredient-taxonomy-v2',
            releasedAt: '2026-04-07T07:50:00.000Z',
            detail: null,
          },
          currentMetadata: {
            status: 'local-fallback',
            runtimeSourceLabel: 'Runtime source · local fallback bundle',
            projectionId: null,
            releasedAt: null,
            detail: 'runtime-reset',
          },
        }}
        diffSummary={{
          changedCollectionCount: 2,
          totalAdded: 3,
          totalRemoved: 1,
          totalChanged: 4,
          hasChanges: true,
          collections: [
            {
              key: 'inventoryRows',
              label: 'สต็อก',
              currentCount: 4,
              incomingCount: 6,
              added: 3,
              removed: 0,
              changed: 1,
              unchanged: 3,
              addedExamples: [
                {
                  identifier: 'RM-INV-005',
                  title: 'กะทิพาสเจอร์ไรส์',
                  detail: 'รหัส: RM-INV-005 · จำนวน: 12 · หน่วย: ถุง',
                },
                {
                  identifier: 'RM-INV-006',
                  title: 'น้ำปลาแท้',
                  detail: 'รหัส: RM-INV-006 · จำนวน: 8 · หน่วย: ขวด',
                },
                {
                  identifier: 'RM-INV-007',
                  title: 'น้ำตาลมะพร้าว',
                  detail: 'รหัส: RM-INV-007 · จำนวน: 5 · หน่วย: ถุง',
                },
              ],
              removedExamples: [],
              changedExamples: [
                {
                  identifier: 'RM-INV-001',
                  title: 'กะทิสด',
                  detail: 'จำนวน: 4 -> 6',
                },
              ],
            },
            {
              key: 'expenseRows',
              label: 'ค่าใช้จ่าย',
              currentCount: 5,
              incomingCount: 4,
              added: 1,
              removed: 1,
              changed: 3,
              unchanged: 1,
              addedExamples: [
                {
                  identifier: 'EXP-007',
                  title: 'การตลาด · ยิงโฆษณา',
                  detail: 'วันที่: 2026-04-07 · มูลค่า: 1200',
                },
              ],
              removedExamples: [
                {
                  identifier: 'EXP-002',
                  title: 'ค่าน้ำ · ค่าน้ำครัวกลาง',
                  detail: 'วันที่: 2026-04-01 · มูลค่า: 450',
                },
              ],
              changedExamples: [
                {
                  identifier: 'EXP-001',
                  title: 'ค่าแก๊ส · เปลี่ยนถังแก๊ส',
                  detail: 'มูลค่า: 890 -> 1020',
                },
              ],
            },
          ],
        }}
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByRole('dialog', { name: /ตรวจสอบก่อนนำเข้า branch-ops.json/i })).toBeTruthy();
    expect(screen.getByText('Ingredient Taxonomy Runtime')).toBeTruthy();
    expect(screen.getByText(/snapshot นี้สร้างจาก Runtime source/i)).toBeTruthy();
    expect(screen.getByText('Snapshot Authority')).toBeTruthy();
    expect(screen.getByText('Current Session Authority')).toBeTruthy();
    expect(screen.getByText('Projection ingredient-taxonomy-v2')).toBeTruthy();
    expect(screen.getByText('เมื่อยืนยัน ระบบจะปรับ ingredient taxonomy ของวัตถุดิบให้ตรงกับ authority ของ session ปัจจุบันก่อนบันทึกลง browser นี้')).toBeTruthy();
    expect(screen.getByText('Tables Changed')).toBeTruthy();
    expect(screen.getByText('สต็อก')).toBeTruthy();
    expect(screen.getByText('ค่าใช้จ่าย')).toBeTruthy();
    expect(screen.getByText('กะทิพาสเจอร์ไรส์')).toBeTruthy();
    expect(screen.getByText(/จำนวน: 4 -> 6/i)).toBeTruthy();
    expect(screen.getByText('ค่าน้ำ · ค่าน้ำครัวกลาง')).toBeTruthy();
    expect(screen.queryByText('น้ำตาลมะพร้าว')).toBeNull();

    await user.click(screen.getByRole('button', { name: /ดูเพิ่ม 1 รายการ/i }));

    expect(screen.getByText('น้ำตาลมะพร้าว')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /ย่อรายการ/i }));

    expect(screen.queryByText('น้ำตาลมะพร้าว')).toBeNull();

    await user.click(screen.getByRole('button', { name: /ลบ 1/i }));

    expect(screen.getByText('กำลังแสดงเฉพาะรายการที่จะถูกลบ')).toBeTruthy();
    expect(screen.queryByText('กะทิพาสเจอร์ไรส์')).toBeNull();
    expect(screen.queryByText(/จำนวน: 4 -> 6/i)).toBeNull();
    expect(screen.getByText('ค่าน้ำ · ค่าน้ำครัวกลาง')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /เพิ่ม 3/i }));

    expect(screen.getByText('กำลังแสดงเฉพาะรายการใหม่ที่จะถูกเพิ่ม')).toBeTruthy();
    expect(screen.getByText('กะทิพาสเจอร์ไรส์')).toBeTruthy();
    expect(screen.queryByText('ค่าน้ำ · ค่าน้ำครัวกลาง')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }));
    await user.click(screen.getByRole('button', { name: 'นำเข้าข้อมูล' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('filters preview examples by search query and can clear the query', async () => {
    const user = userEvent.setup();

    render(
      <AppCollectionsPreviewModal
        isOpen
        title="ตรวจสอบก่อนนำเข้า search-preview.json"
        description="จะเขียนทับข้อมูล operational ใน browser นี้"
        confirmLabel="นำเข้าข้อมูล"
        savedAt="2026-04-07T08:20:00.000Z"
        diffSummary={{
          changedCollectionCount: 2,
          totalAdded: 2,
          totalRemoved: 1,
          totalChanged: 1,
          hasChanges: true,
          collections: [
            {
              key: 'inventoryRows',
              label: 'สต็อก',
              currentCount: 4,
              incomingCount: 5,
              added: 1,
              removed: 0,
              changed: 1,
              unchanged: 4,
              addedExamples: [
                {
                  identifier: 'RM-INV-008',
                  title: 'น้ำมันรำข้าว',
                  detail: 'รหัส: RM-INV-008 · จำนวน: 3 · หน่วย: ขวด',
                },
              ],
              removedExamples: [],
              changedExamples: [
                {
                  identifier: 'RM-INV-001',
                  title: 'กะทิสด',
                  detail: 'จำนวน: 4 -> 6',
                },
              ],
            },
            {
              key: 'expenseRows',
              label: 'ค่าใช้จ่าย',
              currentCount: 5,
              incomingCount: 5,
              added: 1,
              removed: 1,
              changed: 0,
              unchanged: 4,
              addedExamples: [
                {
                  identifier: 'EXP-007',
                  title: 'การตลาด · ยิงโฆษณา',
                  detail: 'วันที่: 2026-04-07 · มูลค่า: 1200',
                },
              ],
              removedExamples: [
                {
                  identifier: 'EXP-002',
                  title: 'ค่าน้ำ · ค่าน้ำครัวกลาง',
                  detail: 'วันที่: 2026-04-01 · มูลค่า: 450',
                },
              ],
              changedExamples: [],
            },
          ],
        }}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    const searchInput = screen.getByRole('textbox', { name: 'ค้นหารายการเปลี่ยนแปลง' });

    await user.type(searchInput, 'ค่าน้ำ');

    expect(screen.getByText('ค่าน้ำ · ค่าน้ำครัวกลาง')).toBeTruthy();
    expect(screen.queryByText('น้ำมันรำข้าว')).toBeNull();
    expect(screen.queryByText('กะทิสด')).toBeNull();

    await user.clear(searchInput);

    expect(screen.getByText('น้ำมันรำข้าว')).toBeTruthy();
    expect(screen.getByText('กะทิสด')).toBeTruthy();

    await user.type(searchInput, 'ไม่มีคำนี้');

    expect(screen.getByText('ไม่พบรายการที่ตรงกับคำค้น')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'ล้างคำค้น' }));

    expect(screen.queryByText('ไม่พบรายการที่ตรงกับคำค้น')).toBeNull();
    expect(screen.getByText('น้ำมันรำข้าว')).toBeTruthy();
  });

  it('shows an empty state when the selected filter has no matching rows', async () => {
    const user = userEvent.setup();

    render(
      <AppCollectionsPreviewModal
        isOpen
        title="ตรวจสอบก่อนนำเข้า added-only.json"
        description="จะเขียนทับข้อมูล operational ใน browser นี้"
        confirmLabel="นำเข้าข้อมูล"
        savedAt="2026-04-07T08:15:00.000Z"
        diffSummary={{
          changedCollectionCount: 1,
          totalAdded: 1,
          totalRemoved: 0,
          totalChanged: 0,
          hasChanges: true,
          collections: [
            {
              key: 'inventoryRows',
              label: 'สต็อก',
              currentCount: 4,
              incomingCount: 5,
              added: 1,
              removed: 0,
              changed: 0,
              unchanged: 4,
              addedExamples: [
                {
                  identifier: 'RM-INV-008',
                  title: 'น้ำมันรำข้าว',
                  detail: 'รหัส: RM-INV-008 · จำนวน: 3 · หน่วย: ขวด',
                },
              ],
              removedExamples: [],
              changedExamples: [],
            },
          ],
        }}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /ลบ 0/i }));

    expect(screen.getByText('ไม่มีรายการในตัวกรองนี้')).toBeTruthy();
    expect(screen.queryByText('น้ำมันรำข้าว')).toBeNull();
  });

  it('renders a custom cancel label when provided', () => {
    render(
      <AppCollectionsPreviewModal
        isOpen
        title="เปรียบเทียบ restore point"
        description="read only"
        confirmLabel="ตรวจสอบการเรียกคืน"
        cancelLabel="ปิดหน้าต่าง"
        savedAt={null}
        diffSummary={{
          changedCollectionCount: 1,
          totalAdded: 1,
          totalRemoved: 0,
          totalChanged: 0,
          hasChanges: true,
          collections: [
            {
              key: 'inventoryRows',
              label: 'สต็อก',
              currentCount: 4,
              incomingCount: 5,
              added: 1,
              removed: 0,
              changed: 0,
              unchanged: 4,
              addedExamples: [
                {
                  identifier: 'RM-INV-009',
                  title: 'กะปิอย่างดี',
                  detail: 'รหัส: RM-INV-009 · จำนวน: 2 · หน่วย: กระปุก',
                },
              ],
              removedExamples: [],
              changedExamples: [],
            },
          ],
        }}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'ปิดหน้าต่าง' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ตรวจสอบการเรียกคืน' })).toBeTruthy();
  });

  it('renders nothing when closed', () => {
    const { container } = render(
      <AppCollectionsPreviewModal
        isOpen={false}
        title="hidden"
        description="hidden"
        confirmLabel="hidden"
        savedAt={null}
        diffSummary={null}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(container.firstChild).toBeNull();
  });
});