import { Edit, Plus, X } from 'lucide-react';

interface FormModalHeaderProps {
  isEdit: boolean;
  title: string;
  onClose: () => void;
}

export function FormModalHeader({ isEdit, title, onClose }: FormModalHeaderProps) {
  return (
    <div className="flex justify-between items-center mb-8 sticky top-0 bg-white z-10 pb-4 border-b border-stone-100">
      <div className="flex items-center gap-3">
        <div className={`p-2 rounded-xl ${isEdit ? 'bg-amber-50 text-amber-600' : 'bg-green-50 text-[#2D5A27]'}`}>
          {isEdit ? <Edit size={24} /> : <Plus size={24} />}
        </div>
        <div>
          <h2 className="text-2xl font-bold text-stone-800">{title}</h2>
          {isEdit && <p className="text-xs text-stone-400 mt-0.5">กำลังแก้ไขข้อมูลที่มีอยู่</p>}
        </div>
      </div>
      <button type="button" aria-label="ปิดหน้าต่าง" onClick={onClose} className="p-2 text-stone-400 hover:bg-stone-100 rounded-full">
        <X size={20} />
      </button>
    </div>
  );
}