-- Channel Profitability (Module A15) — Channel-input write RPCs
-- SECURITY DEFINER write path for the effective-dated channel-revenue inputs
-- (ChannelPrice / AggregatorCommission / PlatformFee) of the unified
-- public.channel_revenue_input table.
--   * create_channel_input — persist an effective-dated channel input (Req 1.1–1.6)
--   * retire_channel_input — close a channel input's open window (append-style; never deletes)
-- Every function re-checks the caller via the A14-shipped public.is_costing_role()
-- helper FIRST (raising 42501 otherwise), resolves the audit actor via
-- public.resolve_actor('system'), validates site/brand scope against A1
-- public.get_active_site_codes(), enforces scope coherence, window order, and the
-- per-kind value range, runs an explicit overlap pre-check (returning a friendly
-- check_violation before the channel_input_no_overlap gist exclusion constraint
-- backstops with unique_violation), and appends a public.channel_profitability_audit_log row.
-- Conventions: lowercase SQL, public. schema, SECURITY DEFINER with
-- set search_path = public, errcode 42501 permission denied / check_violation validation.
-- Applies after 20260609000002 (RLS), so the A15 tables, audit log, and RLS policies
-- already exist; reuses C12 (resolve_actor), A14 (is_costing_role), and A1
-- (get_active_site_codes) — redefines none.

-- =============================================================================
-- create_channel_input — persist an effective-dated channel-revenue input
-- (Req 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 7.3, 7.4, 8.3)
-- =============================================================================

create or replace function public.create_channel_input(
  p_kind public.channel_input_kind,
  p_menu_item_id uuid,
  p_base_sales_type public.sales_type,
  p_sub_channel public.channel_sub_channel,
  p_scope public.cost_scope,
  p_site_code text,
  p_brand_scope uuid,
  p_value numeric,
  p_vat_handling public.vat_handling,
  p_effective_date date,
  p_effective_end date
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_id uuid;
  v_channel text := p_base_sales_type::text || ':' || coalesce(p_sub_channel::text, '');
begin
  -- Authorization re-check FIRST (Req 7.3, 7.4)
  if not public.is_costing_role() then
    raise exception 'permission denied: costing role required' using errcode = '42501';
  end if;

  -- Scope / site coherence (Req 1.6)
  if p_scope = 'site' and p_site_code is null then
    raise exception 'site scope requires a site_code' using errcode = 'check_violation';
  end if;
  if p_scope = 'brand' and p_site_code is not null then
    raise exception 'brand scope must not carry a site_code' using errcode = 'check_violation';
  end if;

  -- VAT_Handling coherence: meaningful only for a ChannelPrice (Req 2.3)
  if p_kind <> 'channel_price' and p_vat_handling is not null then
    raise exception 'vat_handling is only valid for a channel_price input'
      using errcode = 'check_violation';
  end if;

  -- Window order (friendly pre-check; the channel_input_window_order constraint backstops) (Req 1.4)
  if p_effective_end is not null and p_effective_end <= p_effective_date then
    raise exception 'effective_end must be after effective_date' using errcode = 'check_violation';
  end if;

  -- Per-kind value range: price/fee >= 0; commission 0..100 percent (Req 1.5)
  if p_kind = 'aggregator_commission' then
    if p_value < 0 or p_value > 100 then
      raise exception 'aggregator_commission must be between 0 and 100 percent'
        using errcode = 'check_violation';
    end if;
  else
    if p_value < 0 then
      raise exception 'channel_price / platform_fee value must be non-negative'
        using errcode = 'check_violation';
    end if;
  end if;

  -- A1 site / brand validation (Req 1.2, 8.3)
  if p_scope = 'site' then
    if not exists (
      select 1 from public.get_active_site_codes() s
       where s.site_code = p_site_code and s.company_id = p_brand_scope
    ) then
      raise exception 'unknown or inactive site_code % for brand %', p_site_code, p_brand_scope
        using errcode = 'check_violation';
    end if;
  else
    if not exists (
      select 1 from public.get_active_site_codes() s where s.company_id = p_brand_scope
    ) then
      raise exception 'unknown or inactive site_code (brand_scope %)', p_brand_scope
        using errcode = 'check_violation';
    end if;
  end if;

  -- Explicit overlap pre-check: at most one input of the SAME kind may be in effect
  -- for the same MenuItem, Channel, and exact scope at any instant (Req 1.3). Returns a
  -- friendly error before the channel_input_no_overlap gist exclusion constraint raises
  -- unique_violation.
  if exists (
    select 1 from public.channel_revenue_input ci
     where ci.kind = p_kind
       and ci.menu_item_id = p_menu_item_id
       and ci.base_sales_type = p_base_sales_type
       and coalesce(ci.sub_channel::text, '') = coalesce(p_sub_channel::text, '')
       and ci.scope = p_scope
       and coalesce(ci.site_code, '') = coalesce(p_site_code, '')
       and ci.brand_scope = p_brand_scope
       and daterange(ci.effective_date, coalesce(ci.effective_end, 'infinity'::date), '[)')
           && daterange(p_effective_date, coalesce(p_effective_end, 'infinity'::date), '[)')
  ) then
    raise exception 'overlapping effective window for % input on channel % (menu_item %)',
      p_kind, v_channel, p_menu_item_id using errcode = 'check_violation';
  end if;

  insert into public.channel_revenue_input (kind, menu_item_id, base_sales_type, sub_channel,
    scope, site_code, brand_scope, value, vat_handling, effective_date, effective_end, created_by)
  values (p_kind, p_menu_item_id, p_base_sales_type, p_sub_channel, p_scope,
    case when p_scope = 'site' then p_site_code end, p_brand_scope, p_value,
    case when p_kind = 'channel_price' then p_vat_handling end,
    p_effective_date, p_effective_end, v_actor)
  returning id into v_id;

  insert into public.channel_profitability_audit_log (event_type, entity_ref, brand_scope,
    site_code, channel, provenance, a14_basis_source, performed_by)
  values ('channel_input_created', v_id, p_brand_scope,
    case when p_scope = 'site' then p_site_code end, v_channel,
    jsonb_build_object('kind', p_kind, 'menu_item_id', p_menu_item_id,
      'base_sales_type', p_base_sales_type, 'sub_channel', p_sub_channel,
      'scope', p_scope, 'value', p_value, 'vat_handling',
      case when p_kind = 'channel_price' then p_vat_handling end,
      'effective_date', p_effective_date, 'effective_end', p_effective_end),
    '{}'::jsonb, v_actor);

  return v_id;
end;
$$;

-- =============================================================================
-- retire_channel_input — close a channel input's open window
-- (append-style end; never deletes history) (Req 1.4, 7.3, 7.4)
-- =============================================================================

create or replace function public.retire_channel_input(
  p_input_id uuid,
  p_effective_end date
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_input public.channel_revenue_input%rowtype;
  v_channel text;
begin
  -- Authorization re-check FIRST (Req 7.3, 7.4)
  if not public.is_costing_role() then
    raise exception 'permission denied: costing role required' using errcode = '42501';
  end if;

  select * into v_input from public.channel_revenue_input where id = p_input_id;
  if not found then
    raise exception 'unknown channel_revenue_input %', p_input_id using errcode = 'check_violation';
  end if;

  -- Append-style end: never delete history; reject a window-inverting end (Req 1.4)
  if p_effective_end <= v_input.effective_date then
    raise exception 'effective_end must be after effective_date' using errcode = 'check_violation';
  end if;

  update public.channel_revenue_input
     set effective_end = p_effective_end
   where id = p_input_id;

  v_channel := v_input.base_sales_type::text || ':' || coalesce(v_input.sub_channel::text, '');

  insert into public.channel_profitability_audit_log (event_type, entity_ref, brand_scope,
    site_code, channel, provenance, a14_basis_source, performed_by)
  values ('channel_input_retired', p_input_id, v_input.brand_scope, v_input.site_code, v_channel,
    jsonb_build_object('kind', v_input.kind, 'menu_item_id', v_input.menu_item_id,
      'base_sales_type', v_input.base_sales_type, 'sub_channel', v_input.sub_channel,
      'scope', v_input.scope, 'effective_date', v_input.effective_date,
      'effective_end', p_effective_end),
    '{}'::jsonb, v_actor);

  return p_input_id;
end;
$$;
