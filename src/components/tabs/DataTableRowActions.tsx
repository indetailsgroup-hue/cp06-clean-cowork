import { Edit, Trash2 } from 'lucide-react';

interface DataTableRowActionsProps {
  rowIndex: number;
  isDeleteConfirming: boolean;
  onEditRow: (index: number) => void;
  showEditButton?: boolean;
  onDeleteRequest: (index: number) => void;
  onDeleteCancel: () => void;
  onDeleteConfirm: () => void;
}

export function DataTableRowActions({
  rowIndex,
  isDeleteConfirming,
  onEditRow,
  showEditButton = true,
  onDeleteRequest,
  onDeleteCancel,
  onDeleteConfirm,
}: DataTableRowActionsProps) {
  if (isDeleteConfirming) {
    return (
      <div className="flex items-center justify-end gap-2">
        <span className="text-xs text-red-500 font-bold mr-1">ยืนยันลบ?</span>
        <button
          onClick={onDeleteCancel}
          className="px-3 py-1.5 text-xs font-bold border border-stone-200 rounded-lg text-stone-500 hover:bg-stone-100 transition-colors"
        >
          ยกเลิก
        </button>
        <button
          onClick={onDeleteConfirm}
          className="px-3 py-1.5 text-xs font-bold bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors"
        >
          ลบ
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-end gap-2">
      {showEditButton ? (
        <button
          onClick={() => onEditRow(rowIndex)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border border-stone-200 rounded-lg text-stone-600 hover:bg-[#2D5A27] hover:text-white hover:border-[#2D5A27] transition-all"
        >
          <Edit size={13} /> แก้ไข
        </button>
      ) : null}
      <button
        onClick={() => onDeleteRequest(rowIndex)}
        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border border-red-100 rounded-lg text-red-400 hover:bg-red-500 hover:text-white hover:border-red-500 transition-all"
      >
        <Trash2 size={13} /> ลบ
      </button>
    </div>
  );
}