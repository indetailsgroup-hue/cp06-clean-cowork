import type { PricingExportRow } from '../../lib/pricing';
import type { BulkActionPreview, BulkActionType } from './pricingSnapshotInteractionTypes';

function mapAffectedRows(rows: PricingExportRow[]): BulkActionPreview['affectedRows'] {
  return rows.map((row) => ({
    cpId: row.cpId,
    nameTh: row.nameTh,
    approvalStatus: row.approvalStatus,
    calculatedGp: row.calculatedGp,
    completedFields: row.completedFields,
  }));
}

export function buildBulkActionPreview({
  selectedRowsCount,
  selectionScopeRows,
  type,
}: {
  selectedRowsCount: number;
  selectionScopeRows: PricingExportRow[];
  type: BulkActionType;
}): BulkActionPreview {
  if (type === 'send-review') {
    return {
      type,
      title: 'ยืนยันส่งตรวจทานหลายสูตร',
      description: selectedRowsCount > 0
        ? 'ระบบจะส่งตรวจทานเฉพาะสูตรที่เลือกไว้และเข้าเงื่อนไขข้อมูลครบ + ยังเป็นฉบับร่าง'
        : 'ระบบจะส่งเฉพาะสูตรที่กรอกข้อมูลครบ 3 ช่องและยังเป็นฉบับร่างอยู่',
      affectedRows: mapAffectedRows(
        selectionScopeRows.filter((row) => row.isReady && row.approvalStatus === 'draft'),
      ),
    };
  }

  if (type === 'approve-passing') {
    return {
      type,
      title: 'ยืนยันอนุมัติหลายสูตร',
      description: selectedRowsCount > 0
        ? 'ระบบจะอนุมัติเฉพาะสูตรที่เลือกไว้และผ่านเกณฑ์ GP อย่างน้อย 62%'
        : 'ระบบจะอนุมัติเฉพาะสูตรที่ข้อมูลครบและคำนวณ GP ได้ตั้งแต่ 62% ขึ้นไป',
      affectedRows: mapAffectedRows(
        selectionScopeRows.filter((row) => row.isReady && row.calculatedGp !== null && row.calculatedGp >= 62 && row.approvalStatus !== 'approved'),
      ),
    };
  }

  return {
    type,
    title: 'ยืนยันย้อนกลับเป็นร่าง',
    description: selectedRowsCount > 0
      ? 'ระบบจะย้อนเฉพาะสูตรที่เลือกไว้จาก review/approved กลับเป็น draft'
      : 'ระบบจะย้อนสถานะเฉพาะสูตรที่อยู่ใน review หรือ approved กลับเป็น draft',
    affectedRows: mapAffectedRows(
      selectionScopeRows.filter((row) => row.approvalStatus !== 'draft'),
    ),
  };
}