import { Save } from 'lucide-react';

interface FormModalActionsProps {
  isEdit: boolean;
  isSubmitDisabled: boolean;
  submitConstraint?: string | null;
  onClose: () => void;
  onSubmit: () => void;
}

export function FormModalActions({
  isEdit,
  isSubmitDisabled,
  submitConstraint,
  onClose,
  onSubmit,
}: FormModalActionsProps) {
  return (
    <div className="mt-8 flex justify-end gap-3 pt-6 border-t border-stone-100 sticky bottom-0 bg-white pb-2">
      {submitConstraint ? (
        <p className="mr-auto max-w-md text-sm font-medium text-amber-700">{submitConstraint}</p>
      ) : null}
      <button type="button" onClick={onClose} className="px-6 py-3 rounded-xl font-bold text-stone-500 hover:bg-stone-100">
        ยกเลิก
      </button>
      <button
        type="button"
        onClick={onSubmit}
        disabled={isSubmitDisabled}
        className={`px-6 py-3 rounded-xl font-bold text-white flex items-center gap-2 shadow-lg ${isEdit ? 'bg-amber-500 hover:bg-amber-600 shadow-amber-900/20' : 'bg-[#2D5A27] hover:bg-[#1f3f1b] shadow-green-900/20'} disabled:bg-stone-300 disabled:shadow-none disabled:cursor-not-allowed`}
      >
        <Save size={18} /> {isEdit ? 'บันทึกการแก้ไข' : 'บันทึกข้อมูล'}
      </button>
    </div>
  );
}