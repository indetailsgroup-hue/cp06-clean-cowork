// src/features/ai-sales-forecasting/types/forecasting.ts

// Enums mirror the PostgreSQL enum types defined in the forecast migrations.
export type SyncSource = 'pos' | 'line' | 'aggregator';
export type SyncStatus = 'success' | 'failed' | 'partial';
export type OverrideScope = 'day' | 'item';
export type OverrideType = 'pct' | 'flat';

export type ForecastEventType =
  | 'forecast_generated'
  | 'override_created'
  | 'override_removed'
  | 'accuracy_recorded'
  | 'input_synced'
  | 'input_sync_failed';

// DB entity: public.sales_forecast (one row per horizon day of a generation run).
export interface SalesForecast {
  id: string;
  site_code: string;
  forecast_date: string;
  horizon_day: number;
  target_date: string;
  revenue_forecast: number;
  model_version: string;
  input_hash: string;
  low_confidence: boolean;
  generation_run_id: string;
  generated_at: string;
}

// DB entity: public.sales_forecast_item (per-menu-item line of a forecast row).
export interface SalesForecastItem {
  id: string;
  forecast_id: string;
  menu_item_ref: string;
  qty_forecast: number;
  revenue_contribution: number;
}

// DB entity: public.forecast_override (layered, non-destructive adjustment).
export interface ForecastOverride {
  id: string;
  site_code: string;
  scope: OverrideScope;
  forecast_id: string | null;
  forecast_item_id: string | null;
  override_type: OverrideType;
  value: number;
  is_active: boolean;
  set_by: string;
  set_at: string;
  removed_by: string | null;
  removed_at: string | null;
}

// DB entity: public.forecast_accuracy (forecast-vs-actual per site/target date).
export interface ForecastAccuracy {
  id: string;
  site_code: string;
  target_date: string;
  forecasted: number;
  manager_adjusted: number;
  actual: number;
  abs_error: number;
  pct_error: number | null;
  model_version: string;
  computed_at: string;
}

// DB entity: public.forecast_input_sync_log (append-only sync ledger).
export interface ForecastInputSyncLog {
  id: string;
  source: SyncSource;
  site_code: string;
  status: SyncStatus;
  record_count: number;
  error_detail: Record<string, unknown> | null;
  synced_at: string;
}

// DB entity: public.forecast_audit_log (append-only audit trail).
export interface ForecastAuditEntry {
  id: string;
  event_type: ForecastEventType;
  site_code: string;
  entity_ref: string | null;
  performed_by: string;
  performed_at: string;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  detail: Record<string, unknown>;
}

// RPC return shape: get_forecast_contract — per Horizon_Day revenue base + adjusted.
export interface ForecastContractDay {
  horizon_day: number;
  target_date: string;
  revenue_base: number;
  revenue_adjusted: number;
  model_version: string;
  generated_at: string;
}

// RPC return shape: get_item_forecast — per Menu_Item_Ref qty base + adjusted.
export interface ForecastContractItem {
  menu_item_ref: string;
  qty_base: number;
  qty_adjusted: number;
}

// RPC return shape: get_accuracy_series — aligned AI-vs-Manager-vs-Actual series.
export interface AccuracySeriesPoint {
  target_date: string;
  forecasted: number;
  manager_adjusted: number;
  actual: number;
  abs_error: number;
  pct_error: number | null;
}

// RPC return shape: get_sync_freshness — latest successful synced_at per source.
export interface SyncFreshness {
  source: SyncSource;
  last_success_at: string | null;
}

// Generic paginated envelope for filtered list reads (e.g. the audit viewer).
export interface PaginatedResponse<T> {
  data: T[];
  total_count: number;
  page: number;
  page_size: number;
}
