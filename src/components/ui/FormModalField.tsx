import type { FormField } from '../../types';

interface FormModalFieldProps {
  activeTab: string;
  field: FormField;
  value: string;
  onChange: (value: string) => void;
}

export function FormModalField({ activeTab, field, value, onChange }: FormModalFieldProps) {
  if (field.type === 'select') {
    return (
      <div className="flex flex-col gap-1.5">
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 appearance-none cursor-pointer"
        >
          <option value="">-- เลือก --</option>
          {field.options?.map((option, optionIndex) => (
            <option key={optionIndex} value={option}>
              {option}
            </option>
          ))}
        </select>
        {value.trim().length === 0 && (
          <span className="text-xs text-red-500 ml-1">กรุณาเลือกค่า</span>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <input
        type={field.type || 'text'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={`ระบุ${field.label}...`}
        className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
      />
      {field.type === 'number' && value !== '' && Number(value) < 0 && (
        <span className="text-xs text-red-500 ml-1">ค่าต้องมากกว่าหรือเท่ากับ 0</span>
      )}
      {activeTab === 'sales' && field.name === 'qty' && (value === '' || Number(value) < 1) && (
        <span className="text-xs text-red-500 ml-1">จำนวนจานต้องอย่างน้อย 1</span>
      )}
      {activeTab === 'menu' && field.name === 'price' && value.trim().length === 0 && (
        <span className="text-xs text-red-500 ml-1">กรุณาระบุราคาขาย</span>
      )}
      {field.name === 'yield' && (
        <span className={`text-xs ml-1 ${activeTab === 'master_sauce' && (value === '' || Number(value) <= 0) ? 'text-red-500' : 'text-stone-400'}`}>
          {activeTab === 'master_sauce' && (value === '' || Number(value) <= 0)
            ? 'yield ต้องมากกว่า 0'
            : 'กรอกเป็นกิโลกรัม เช่น `1` = 1,000 g'}
        </span>
      )}
    </div>
  );
}