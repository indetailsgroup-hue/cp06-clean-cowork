// src/features/ai-predictive-ordering/components/UnmappedItemsNotice.tsx
// Advisory notice surfacing two generation gaps recorded on the ordering_session:
//   - unmappedItems: forecast menu items with no recipe_ingredient mapping, so
//     their demand could not be exploded into ingredient demand (Req 1.6).
//   - unsuppliableIngredients: ingredients with positive net requirement but no
//     active supplier_item, so they could not be placed on any PO (Req 4.5).
// Renders nothing when both lists are empty.
// Validates: Requirements 1.6, 4.5

interface UnmappedItemsNoticeProps {
  /** Forecast menu items without a recipe→ingredient mapping (Req 1.6). */
  unmappedItems: string[];
  /** Net-required ingredients without an active supplier (Req 4.5). */
  unsuppliableIngredients: string[];
}

function NoticeSection({
  title,
  description,
  items,
}: {
  title: string;
  description: string;
  items: string[];
}) {
  if (items.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-semibold text-amber-800">
        {title} <span className="font-normal text-amber-600">({items.length})</span>
      </p>
      <p className="text-xs text-amber-700">{description}</p>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <li
            key={item}
            className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-xs text-amber-900"
          >
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function UnmappedItemsNotice({
  unmappedItems,
  unsuppliableIngredients,
}: UnmappedItemsNoticeProps) {
  // Render nothing when there is nothing to warn about.
  if (unmappedItems.length === 0 && unsuppliableIngredients.length === 0) {
    return null;
  }

  return (
    <div
      role="alert"
      aria-live="polite"
      className="flex flex-col gap-4 rounded-[1.5rem] border border-amber-200 bg-amber-50 p-5"
    >
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="text-lg">
          ⚠️
        </span>
        <h3 className="text-sm font-bold text-amber-900">
          รายการที่ต้องตรวจสอบเพิ่มเติม
        </h3>
      </div>

      <NoticeSection
        title="เมนูที่ยังไม่มีสูตร (Unmapped menu items)"
        description="เมนูเหล่านี้ไม่มีการแมปสูตร→วัตถุดิบ จึงไม่ถูกแปลงเป็นความต้องการวัตถุดิบในรอบนี้"
        items={unmappedItems}
      />

      <NoticeSection
        title="วัตถุดิบที่ไม่มีซัพพลายเออร์ (Unsuppliable ingredients)"
        description="วัตถุดิบเหล่านี้มีความต้องการสุทธิ แต่ไม่มีซัพพลายเออร์ที่ใช้งานอยู่ จึงไม่ถูกจัดลงใบสั่งซื้อใด"
        items={unsuppliableIngredients}
      />
    </div>
  );
}
