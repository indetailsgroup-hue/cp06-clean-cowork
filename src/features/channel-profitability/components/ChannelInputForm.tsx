// src/features/channel-profitability/components/ChannelInputForm.tsx
// Create-an-effective-dated-channel-revenue-input form. A react-hook-form form captures
// the kind (ChannelPrice / AggregatorCommission / PlatformFee), the MenuItem, the Channel
// (base Sales_Type + optional Sub_Channel), the scope (site | brand), an optional
// site_code, the brand scope, the value, an optional VAT handling (ChannelPrice only),
// and a half-open effective window, then validates the candidate CLIENT-SIDE with the
// conjunctive channelInputSchema (per-kind value range, effective_end > effective_date,
// scope/site coherence, VAT coherence; Req 1.1, 1.4, 1.5, 1.6, 2.3) before calling
// useCreateChannelInput().mutateAsync (create_channel_input).
//
// The SECURITY DEFINER RPC re-checks the Costing_Role (42501), re-validates the MenuItem
// and A1 site/brand and the per-row window order (check_violation), and rejects an
// overlapping effective window via the `exclude using gist` constraint + explicit
// pre-check (unique_violation). All three SQLSTATEs surface as a typed, NON-RETRYABLE
// ChannelProfitabilityRpcError shown inline so the form FAILS CLOSED (mirrors CostRateForm).
// Validates: Requirements 1.1, 1.3, 1.4, 1.5, 1.6

import { useForm } from 'react-hook-form';
import { useCreateChannelInput } from '../hooks/useChannelInputs';
import { isChannelProfitabilityRpcError } from '../hooks/channelProfitabilityErrors';
import { channelInputSchema } from '../schemas/channelInputSchema';
import type {
  ChannelInputKind,
  CostScope,
  SalesType,
  SubChannel,
  VatHandling,
} from '../types/channelProfitability';

// Local form shape: numbers + nullable fields are captured as text / sentinel strings so
// an empty box is a clean validation error rather than NaN/undefined, then normalised into
// the conjunctive channelInputSchema candidate on submit (mirrors CostRateForm).
interface ChannelInputFormFields {
  kind: ChannelInputKind;
  menu_item_id: string;
  base_sales_type: SalesType;
  sub_channel: '' | SubChannel; // '' = no sub-channel (base Sales_Type only)
  scope: CostScope;
  site_code: string;
  brand_scope: string;
  value: string;
  vat_handling: '' | VatHandling; // '' = none (required-none for non-ChannelPrice kinds)
  effective_date: string;
  effective_end: string;
}

const KIND_OPTIONS: { value: ChannelInputKind; label: string }[] = [
  { value: 'channel_price', label: 'ราคาขาย (Channel Price)' },
  { value: 'aggregator_commission', label: 'ค่าคอมมิชชัน (Aggregator Commission %)' },
  { value: 'platform_fee', label: 'ค่าธรรมเนียมแพลตฟอร์ม (Platform Fee)' },
];

const SALES_TYPE_OPTIONS: { value: SalesType; label: string }[] = [
  { value: 'dine_in', label: 'ทานในร้าน (Dine-in)' },
  { value: 'delivery', label: 'เดลิเวอรี (Delivery)' },
  { value: 'takeaway', label: 'ซื้อกลับ (Takeaway)' },
];

const SUB_CHANNEL_OPTIONS: { value: '' | SubChannel; label: string }[] = [
  { value: '', label: 'ไม่มี (Base Sales_Type only)' },
  { value: 'grabfood', label: 'GrabFood' },
  { value: 'lineman', label: 'LINEMAN' },
  { value: 'robinhood', label: 'Robinhood' },
  { value: 'line_oa', label: 'LINE OA' },
  { value: 'first_party', label: 'First-party' },
];

const SCOPE_OPTIONS: { value: CostScope; label: string }[] = [
  { value: 'site', label: 'เฉพาะสาขา (Site-scoped)' },
  { value: 'brand', label: 'ทั้งแบรนด์ (Brand-wide)' },
];

const VAT_OPTIONS: { value: '' | VatHandling; label: string }[] = [
  { value: '', label: 'ไม่ระบุ (None)' },
  { value: 'inclusive', label: 'รวม VAT (Inclusive)' },
  { value: 'exclusive', label: 'ไม่รวม VAT (Exclusive)' },
];

// ===== Error classification (mirrors the costing-engine house pattern) =====

type Feedback =
  | { kind: 'blocked'; message: string }
  | { kind: 'retryable'; message: string };

function classifyError(error: unknown): Feedback {
  if (isChannelProfitabilityRpcError(error) && error.nonRetryable) {
    if (error.code === '42501') {
      return {
        kind: 'blocked',
        message:
          'ไม่มีสิทธิ์สร้างอินพุตช่องทาง — ต้องเป็น Costing_Role (finance / operations / admin)',
      };
    }
    // check_violation (23514): unknown/inactive site_code, non-coherent scope/site, an
    // invalid window order, an out-of-range value, or VAT incoherence. unique_violation
    // (23505): an overlapping effective window for the same kind/channel/scope (Req 1.2–1.6).
    return {
      kind: 'blocked',
      message:
        error.message ||
        'ข้อมูลไม่ผ่านการตรวจสอบ — ตรวจสอบสาขา/แบรนด์ (A1) ขอบเขต ช่วงวันที่ซ้อนทับ และช่วงค่าที่อนุญาต',
    };
  }
  const message =
    error instanceof Error ? error.message : 'เกิดข้อผิดพลาดในการสร้างอินพุตช่องทาง';
  return { kind: 'retryable', message };
}

// ===== Main component =====

interface ChannelInputFormProps {
  /** Default MenuItem id (A3 uuid) to pre-fill; remains editable. */
  menuItemId?: string;
  /** Default Brand_Scope (A1 company_id) to pre-fill; remains editable. */
  brandScope?: string;
  /** Called with the new channel_revenue_input id after a successful create. */
  onCreated?: (channelInputId: string) => void;
}

export function ChannelInputForm({
  menuItemId = '',
  brandScope = '',
  onCreated,
}: ChannelInputFormProps) {
  const createChannelInput = useCreateChannelInput();

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<ChannelInputFormFields>({
    defaultValues: {
      kind: 'channel_price',
      menu_item_id: menuItemId,
      base_sales_type: 'dine_in',
      sub_channel: '',
      scope: 'site',
      site_code: '',
      brand_scope: brandScope,
      value: '',
      vat_handling: '',
      effective_date: '',
      effective_end: '',
    },
  });

  const selectedScope = watch('scope');
  const selectedKind = watch('kind');
  const isChannelPrice = selectedKind === 'channel_price';

  const onSubmit = handleSubmit(async (values) => {
    clearErrors('root.serverError');

    // Normalise empty inputs to null and discriminate site_code / vat_handling so the
    // schema's coherence + window-order + per-kind range rules hold (Req 1.1, 1.4-1.6, 2.3).
    const candidate = {
      kind: values.kind,
      menu_item_id: values.menu_item_id.trim(),
      base_sales_type: values.base_sales_type,
      sub_channel: values.sub_channel === '' ? null : values.sub_channel,
      scope: values.scope,
      site_code:
        values.scope === 'site' ? values.site_code.trim() || null : null,
      brand_scope: values.brand_scope.trim(),
      value: values.value.trim() === '' ? NaN : Number(values.value),
      vat_handling:
        values.kind === 'channel_price' && values.vat_handling !== ''
          ? values.vat_handling
          : null,
      effective_date: values.effective_date,
      effective_end:
        values.effective_end.trim() === '' ? null : values.effective_end,
    };

    const result = channelInputSchema.safeParse(candidate);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if (
          field === 'kind' ||
          field === 'menu_item_id' ||
          field === 'base_sales_type' ||
          field === 'sub_channel' ||
          field === 'scope' ||
          field === 'site_code' ||
          field === 'brand_scope' ||
          field === 'value' ||
          field === 'vat_handling' ||
          field === 'effective_date' ||
          field === 'effective_end'
        ) {
          setError(field, { type: 'validation', message: issue.message });
        } else {
          setError('root.serverError', {
            type: 'blocked',
            message: issue.message,
          });
        }
      }
      return;
    }

    try {
      const channelInputId = await createChannelInput.mutateAsync(result.data);
      reset({
        kind: result.data.kind,
        menu_item_id: result.data.menu_item_id,
        base_sales_type: result.data.base_sales_type,
        sub_channel: result.data.sub_channel ?? '',
        scope: result.data.scope,
        site_code: result.data.site_code ?? '',
        brand_scope: result.data.brand_scope,
        value: '',
        vat_handling: '',
        effective_date: '',
        effective_end: '',
      });
      onCreated?.(channelInputId);
    } catch (error) {
      const feedback = classifyError(error);
      setError('root.serverError', {
        type: feedback.kind,
        message: feedback.message,
      });
    }
  });

  const rootError = errors.root?.serverError;
  const busy = isSubmitting || createChannelInput.isPending;

  return (
    <div className="rounded-[2rem] border border-stone-100 bg-white p-6 shadow-sm">
      <div className="mb-5">
        <h2 className="text-lg font-bold text-stone-800">
          สร้างอินพุตรายได้ช่องทาง (Create Channel Input)
        </h2>
        <p className="mt-1 text-sm text-stone-500">
          อินพุตรายได้ช่องทางแบบกำหนดช่วงวันที่ (effective-dated) ต่อเมนู ช่องทาง และขอบเขต —
          สำหรับวันคิดกำไรหนึ่งวันจะมีอินพุตแต่ละชนิดที่ใช้ได้เพียงหนึ่งเดียว
          ระบบจะปฏิเสธช่วงวันที่ที่ซ้อนทับกัน
        </p>
      </div>

      <form
        onSubmit={onSubmit}
        noValidate
        aria-label="สร้างอินพุตรายได้ช่องทาง (Create channel input)"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* kind */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ci-kind" className="text-xs font-medium text-stone-700">
              ชนิดอินพุต (Kind)
            </label>
            <select
              id="ci-kind"
              {...register('kind')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            >
              {KIND_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* menu_item_id */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ci-menu-item-id" className="text-xs font-medium text-stone-700">
              รหัสเมนู A3 (MenuItem id)
            </label>
            <input
              id="ci-menu-item-id"
              type="text"
              placeholder="00000000-0000-0000-0000-000000000000"
              aria-invalid={errors.menu_item_id ? 'true' : 'false'}
              aria-describedby={errors.menu_item_id ? 'ci-menu-item-id-error' : undefined}
              {...register('menu_item_id')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.menu_item_id && (
              <p id="ci-menu-item-id-error" role="alert" className="text-xs text-red-600">
                {errors.menu_item_id.message}
              </p>
            )}
          </div>

          {/* base_sales_type */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ci-base-sales-type" className="text-xs font-medium text-stone-700">
              ประเภทการขาย (Base Sales_Type)
            </label>
            <select
              id="ci-base-sales-type"
              {...register('base_sales_type')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            >
              {SALES_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* sub_channel */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ci-sub-channel" className="text-xs font-medium text-stone-700">
              ช่องทางย่อย (Sub_Channel)
            </label>
            <select
              id="ci-sub-channel"
              {...register('sub_channel')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            >
              {SUB_CHANNEL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* scope */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ci-scope" className="text-xs font-medium text-stone-700">
              ขอบเขต (Scope)
            </label>
            <select
              id="ci-scope"
              {...register('scope')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            >
              {SCOPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* site_code (only meaningful when scope = site) */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ci-site-code" className="text-xs font-medium text-stone-700">
              รหัสสาขา (Site_Code){selectedScope === 'brand' ? ' — ไม่ใช้กับขอบเขตแบรนด์' : ''}
            </label>
            <input
              id="ci-site-code"
              type="text"
              placeholder="BKK-SILOM-01"
              disabled={selectedScope === 'brand'}
              aria-invalid={errors.site_code ? 'true' : 'false'}
              aria-describedby={errors.site_code ? 'ci-site-code-error' : undefined}
              {...register('site_code')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20 disabled:cursor-not-allowed disabled:opacity-50"
            />
            {errors.site_code && (
              <p id="ci-site-code-error" role="alert" className="text-xs text-red-600">
                {errors.site_code.message}
              </p>
            )}
          </div>

          {/* brand_scope */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ci-brand-scope" className="text-xs font-medium text-stone-700">
              ขอบเขตแบรนด์ (Brand_Scope / company_id)
            </label>
            <input
              id="ci-brand-scope"
              type="text"
              placeholder="00000000-0000-0000-0000-000000000000"
              aria-invalid={errors.brand_scope ? 'true' : 'false'}
              aria-describedby={errors.brand_scope ? 'ci-brand-scope-error' : undefined}
              {...register('brand_scope')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 font-mono text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.brand_scope && (
              <p id="ci-brand-scope-error" role="alert" className="text-xs text-red-600">
                {errors.brand_scope.message}
              </p>
            )}
          </div>

          {/* value */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ci-value" className="text-xs font-medium text-stone-700">
              {selectedKind === 'aggregator_commission'
                ? 'ค่าคอมมิชชัน (Commission % — 0 ถึง 100)'
                : 'มูลค่า (Value / currency)'}
            </label>
            <input
              id="ci-value"
              type="number"
              step="any"
              min="0"
              max={selectedKind === 'aggregator_commission' ? '100' : undefined}
              placeholder="0.0000"
              aria-invalid={errors.value ? 'true' : 'false'}
              aria-describedby={errors.value ? 'ci-value-error' : undefined}
              {...register('value')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.value && (
              <p id="ci-value-error" role="alert" className="text-xs text-red-600">
                {errors.value.message}
              </p>
            )}
          </div>

          {/* vat_handling (only meaningful for a ChannelPrice) */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ci-vat-handling" className="text-xs font-medium text-stone-700">
              การจัดการ VAT (VAT Handling)
              {!isChannelPrice ? ' — ใช้กับราคาขายเท่านั้น' : ''}
            </label>
            <select
              id="ci-vat-handling"
              disabled={!isChannelPrice}
              aria-invalid={errors.vat_handling ? 'true' : 'false'}
              aria-describedby={errors.vat_handling ? 'ci-vat-handling-error' : undefined}
              {...register('vat_handling')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {VAT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {errors.vat_handling && (
              <p id="ci-vat-handling-error" role="alert" className="text-xs text-red-600">
                {errors.vat_handling.message}
              </p>
            )}
          </div>

          {/* effective_date */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ci-effective-date" className="text-xs font-medium text-stone-700">
              วันที่เริ่มมีผล (Effective Date)
            </label>
            <input
              id="ci-effective-date"
              type="date"
              aria-invalid={errors.effective_date ? 'true' : 'false'}
              aria-describedby={errors.effective_date ? 'ci-effective-date-error' : undefined}
              {...register('effective_date')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.effective_date && (
              <p id="ci-effective-date-error" role="alert" className="text-xs text-red-600">
                {errors.effective_date.message}
              </p>
            )}
          </div>

          {/* effective_end (optional — open window when blank) */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ci-effective-end" className="text-xs font-medium text-stone-700">
              วันที่สิ้นสุด (Effective End — เว้นว่างหากยังเปิดอยู่)
            </label>
            <input
              id="ci-effective-end"
              type="date"
              aria-invalid={errors.effective_end ? 'true' : 'false'}
              aria-describedby={errors.effective_end ? 'ci-effective-end-error' : undefined}
              {...register('effective_end')}
              className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-sm outline-none focus:border-[#2D5A27] focus:bg-white focus:ring-2 focus:ring-[#2D5A27]/20"
            />
            {errors.effective_end && (
              <p id="ci-effective-end-error" role="alert" className="text-xs text-red-600">
                {errors.effective_end.message}
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="submit"
            disabled={busy}
            aria-disabled={busy}
            className="rounded-xl bg-[#2D5A27] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#234a1f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'กำลังบันทึก...' : 'สร้างอินพุตช่องทาง'}
          </button>
        </div>

        {rootError?.type === 'blocked' && (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-4 flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
          >
            <span className="font-semibold">ไม่สามารถสร้างอินพุตช่องทางได้</span>
            <span>{rootError.message}</span>
            <span className="text-xs text-amber-600">
              คำขอนี้ถูกปฏิเสธตามการตรวจสอบและจะไม่ลองใหม่อัตโนมัติ
            </span>
          </div>
        )}

        {rootError?.type === 'retryable' && (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          >
            {rootError.message}
          </div>
        )}
      </form>
    </div>
  );
}
