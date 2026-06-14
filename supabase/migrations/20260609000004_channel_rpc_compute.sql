-- Channel Profitability (Module A15) — Profitability computation write RPC
-- (consume the A14 cost basis VERBATIM, fail closed) plus the shared channel-input
-- resolution SQL twin.
--   * round2_half_up                 — round-half-up to 2 decimal places (Req 2.6)
--   * resolve_channel_input_row      — select the single channel_revenue_input in effect,
--                                      site-over-brand precedence; RAISES when none applies —
--                                      never a default or zero (Req 1.7, 1.8, 1.9)
--   * compute_channel_profitability  — obtain the A14_Cost_Basis verbatim via the A14 read
--                                      RPC, FAIL CLOSED on channel_cost_unavailable, resolve
--                                      the channel inputs, compute revenue/margins/KPIs/
--                                      viability (2dp round-half-up), write a DRAFT
--                                      profitability_snapshot + audit (Req 2.1-2.10, 3.1-3.6,
--                                      6.1, 6.3)
--
-- resolve_channel_input_row is the SQL twin of the pure resolveChannelInput: it is the shared
-- resolver used by BOTH this write RPC (compute_channel_profitability) and the read RPCs
-- (resolve_channel_input / get_channel_ranking, ordered after this migration — exactly like
-- A14's resolve_cost_rate_row). It is SECURITY INVOKER so the RLS-scoped read path sees only
-- permitted rows, while inside the SECURITY DEFINER compute_channel_profitability it runs under
-- the definer's rights. It NEVER returns a default or zero — when no input is in effect it
-- raises a check_violation identifying the kind, Channel, and date (Req 1.8).
--
-- compute_channel_profitability does revenue/commission math, NOT cost math. It obtains the
-- A14_Cost_Basis EXACTLY as A14 returns it through public.get_menu_cost (which internally
-- resolves the MenuItem -> Active_Published_Version -> standard/actual cost_snapshot by basis)
-- and FAILS CLOSED — producing no result and writing no snapshot — when the basis is
-- available:false, returns error:'explosion_failed', or is not posted (Req 2.1, 2.7, 2.8, 8.1).
-- It substitutes NO default or zero cost.
--
-- Conventions: lowercase SQL, public. schema, SECURITY DEFINER with set search_path = public,
-- errcode 42501 permission denied / check_violation validation, audit actor via
-- public.resolve_actor('system'). Applies after 20260609000003 (channel-input write RPCs), so
-- the A15 enums, tables, audit log, RLS policies, and the create/retire RPCs already exist;
-- reuses C12 (resolve_actor), A14 (is_costing_role, get_menu_cost), and A1
-- (get_active_site_codes) — redefines none.

-- =============================================================================
-- round2_half_up — round a numeric to 2 decimal places, half-up toward +infinity
-- (Req 2.6). PostgreSQL's round(numeric, 2) rounds half AWAY from zero, which differs
-- from the pure core's round-half-up (Math.round) for negative values such as a negative
-- ChannelMargin or Profit_%; floor(x*100 + 0.5)/100 is round-half-up toward +infinity and
-- matches the pure-core round2HalfUp exactly across the sign range.
-- =============================================================================

create or replace function public.round2_half_up(p_value numeric)
returns numeric
language sql
immutable
set search_path = public as $$
  select case when p_value is null then null else floor(p_value * 100 + 0.5) / 100 end;
$$;

comment on function public.round2_half_up(numeric) is
  'Round a numeric to 2 decimal places, half-up toward +infinity (floor(x*100 + 0.5)/100), matching the A15 pure-core round2HalfUp across the sign range (Req 2.6).';

-- =============================================================================
-- resolve_channel_input_row — Input_Resolution SQL twin (Req 1.7, 1.8, 1.9)
-- Select the single channel_revenue_input of p_kind whose half-open window
-- [effective_date, effective_end) covers p_computation_date for the MenuItem + Channel
-- (base_sales_type + sub_channel) + brand_scope, PREFERRING scope = 'site' (matching
-- p_site_code) over scope = 'brand' when both are in effect. The channel_input_no_overlap
-- gist exclusion constraint guarantees at most one input per (kind, MenuItem, Channel, exact
-- scope) is in effect, so this ordering deterministically yields the single site input, else
-- the single brand input. RAISES check_violation when none applies — never a default or zero
-- (Req 1.8).
-- =============================================================================

create or replace function public.resolve_channel_input_row(
  p_kind public.channel_input_kind,
  p_menu_item_id uuid,
  p_base_sales_type public.sales_type,
  p_sub_channel public.channel_sub_channel,
  p_scope public.cost_scope,
  p_site_code text,
  p_brand_scope uuid,
  p_computation_date date
)
returns public.channel_revenue_input
language plpgsql
stable
security invoker
set search_path = public as $$
declare
  v_row public.channel_revenue_input%rowtype;
  v_channel text := p_base_sales_type::text || ':' || coalesce(p_sub_channel::text, '');
begin
  select ci.* into v_row
    from public.channel_revenue_input ci
   where ci.kind = p_kind
     and ci.menu_item_id = p_menu_item_id
     and ci.base_sales_type = p_base_sales_type
     and coalesce(ci.sub_channel::text, '') = coalesce(p_sub_channel::text, '')
     and ci.brand_scope = p_brand_scope
     and ci.effective_date <= p_computation_date
     and (ci.effective_end is null or ci.effective_end > p_computation_date)
     and (
       (ci.scope = 'site' and ci.site_code = p_site_code)
       or ci.scope = 'brand'
     )
   -- Site-over-brand precedence (Req 1.9): a Site_Code-scoped input wins over a brand-wide
   -- input when both cover the computation date.
   order by case when ci.scope = 'site' then 0 else 1 end, ci.effective_date desc
   limit 1;

  -- No input in effect (or none visible under RLS) ⇒ explicit error identifying the kind,
  -- Channel, and date; never a default or zero value (Req 1.8).
  if v_row.id is null then
    raise exception 'no channel input in effect for kind % channel % on %',
      p_kind, v_channel, p_computation_date using errcode = 'check_violation';
  end if;

  return v_row;
end;
$$;

comment on function public.resolve_channel_input_row(public.channel_input_kind, uuid, public.sales_type, public.channel_sub_channel, public.cost_scope, text, uuid, date) is
  'Input_Resolution SQL twin (shared by compute_channel_profitability and the read RPCs): selects the single channel_revenue_input of a kind whose half-open window covers the computation date for a MenuItem + Channel + brand, preferring scope = site over scope = brand. Raises check_violation ("no channel input in effect for kind % channel % on %") when none applies — never a default/zero (Req 1.7, 1.8, 1.9).';

-- =============================================================================
-- compute_channel_profitability — consume A14 verbatim, fail closed, write DRAFT snapshot
-- (Req 2.1-2.10, 3.1-3.6, 6.1, 6.3, 7.3, 7.4, 8.1)
-- =============================================================================
-- p_promo_discount reduces GrossRevenue (the ChannelPrice). Its UNIT depends on
-- p_promo_discount_is_fixed: when false (the default) it is a PERCENTAGE reduction (0..100);
-- when true it is a FIXED currency amount (0..ChannelPrice) subtracted directly. Both modes
-- are supported (Req 2.2).
-- p_food_cost_denominator selects the Channel_Food_Cost_% basis: 'channel_price' uses the
-- GrossRevenue (ChannelPrice); any other value (e.g. 'net_revenue') uses NetRevenue.
-- p_vat_rate is the applicable VAT rate as a fraction (e.g. 0.07); only applied when the
-- resolved ChannelPrice's vat_handling is 'inclusive'.
create or replace function public.compute_channel_profitability(
  p_menu_item_id uuid,
  p_recipe_version_id uuid,
  p_base_sales_type public.sales_type,
  p_sub_channel public.channel_sub_channel,
  p_scope public.cost_scope,
  p_site_code text,
  p_brand_scope uuid,
  p_costing_date date,
  p_cost_basis public.cost_basis,
  p_food_cost_denominator text,
  p_promo_discount numeric,
  p_vat_rate numeric,
  p_viability_threshold numeric,
  p_promo_discount_is_fixed boolean default false
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_channel text := p_base_sales_type::text || ':' || coalesce(p_sub_channel::text, '');
  v_basis jsonb;
  v_a14_cost numeric(16,4);
  v_price public.channel_revenue_input%rowtype;
  v_commission public.channel_revenue_input%rowtype;
  v_fee public.channel_revenue_input%rowtype;
  v_discount numeric := coalesce(p_promo_discount, 0);
  v_discount_is_fixed boolean := coalesce(p_promo_discount_is_fixed, false);
  v_vat_rate numeric := coalesce(p_vat_rate, 0);
  v_threshold numeric := coalesce(p_viability_threshold, 0);
  v_gross numeric(16,4);
  v_post_discount numeric(16,4);
  v_net numeric(16,4);
  v_commission_amt numeric(16,4);
  v_platform_fee numeric(16,4);
  v_channel_fees numeric(16,4);
  v_channel_margin numeric(16,4);
  v_contribution_margin numeric(16,4);
  v_fc_denom numeric(16,4);
  v_food_cost_pct numeric(10,4);
  v_profit_pct numeric(10,4);
  v_contribution_pct numeric(10,4);
  v_viability boolean;
  v_snapshot_id uuid;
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

  -- Validate scope against A1 (Req 8.3)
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

  -- Obtain the A14_Cost_Basis VERBATIM via the A14 read RPC; NEVER recompute (Req 2.1, 2.8, 8.1).
  -- get_menu_cost resolves the MenuItem -> Active_Published_Version -> standard/actual snapshot
  -- by basis and returns { available: true, menu_cost, status, ... } or an unavailable object.
  v_basis := public.get_menu_cost(p_menu_item_id, p_base_sales_type, p_costing_date, p_cost_basis::text);

  -- FAIL CLOSED on channel_cost_unavailable: produce no result, write no snapshot, substitute
  -- no default/zero cost (Req 2.7). The basis is unavailable when available is not true (covers
  -- error:'explosion_failed', reason:'no_snapshot' / 'no_active_recipe_version' /
  -- 'menu_item_not_found' / 'invalid_basis'), or when the resolved snapshot is not posted (an
  -- unposted basis is not a valid cost basis — Req 2.1, 2.7).
  if coalesce((v_basis ->> 'available')::boolean, false) is not true then
    raise exception
      'channel_cost_unavailable: A14 cost basis unavailable for menu_item % sales_type % (%)',
      p_menu_item_id, p_base_sales_type,
      coalesce(v_basis ->> 'error', v_basis ->> 'reason', 'unavailable')
      using errcode = 'check_violation';
  end if;
  if (v_basis ->> 'status') is distinct from 'posted' then
    raise exception
      'channel_cost_unavailable: A14 cost basis is not posted for menu_item % sales_type % (status %)',
      p_menu_item_id, p_base_sales_type, coalesce(v_basis ->> 'status', 'unknown')
      using errcode = 'check_violation';
  end if;

  -- Use the A14 figure EXACTLY as returned — never alter or re-derive it (Req 2.8).
  v_a14_cost := (v_basis ->> 'menu_cost')::numeric;

  -- Resolve the required channel inputs site-over-brand; each RAISES if none in effect
  -- (Req 1.7, 1.8, 1.9).
  v_price := public.resolve_channel_input_row('channel_price', p_menu_item_id,
    p_base_sales_type, p_sub_channel, p_scope, p_site_code, p_brand_scope, p_costing_date);
  v_commission := public.resolve_channel_input_row('aggregator_commission', p_menu_item_id,
    p_base_sales_type, p_sub_channel, p_scope, p_site_code, p_brand_scope, p_costing_date);
  v_fee := public.resolve_channel_input_row('platform_fee', p_menu_item_id,
    p_base_sales_type, p_sub_channel, p_scope, p_site_code, p_brand_scope, p_costing_date);

  -- Revenue math (Req 2.2, 2.3, 2.6): post-discount gross reduces GrossRevenue (ChannelPrice)
  -- by Promo_Discount, applied either as a PERCENTAGE (0..100) or a FIXED currency amount
  -- (0..ChannelPrice) per p_promo_discount_is_fixed; NetRevenue removes VAT per vat_handling
  -- BEFORE rounding when inclusive, otherwise treats the post-discount gross as NetRevenue.
  -- All monetary outputs 2dp round-half-up.
  if v_discount < 0 then
    raise exception 'promo discount must not be negative (got %)', v_discount
      using errcode = 'check_violation';
  end if;
  v_gross := public.round2_half_up(v_price.value);
  if v_discount_is_fixed then
    -- Fixed-amount discount: must not exceed the ChannelPrice (post-discount gross stays >= 0).
    if v_discount > v_price.value then
      raise exception 'fixed promo discount % exceeds channel price %', v_discount, v_price.value
        using errcode = 'check_violation';
    end if;
    v_post_discount := public.round2_half_up(v_price.value - v_discount);
  else
    -- Percentage discount: bounded 0..100 percent.
    if v_discount > 100 then
      raise exception 'percentage promo discount % exceeds 100', v_discount
        using errcode = 'check_violation';
    end if;
    v_post_discount := public.round2_half_up(v_price.value * (1 - v_discount / 100));
  end if;
  if v_price.vat_handling = 'inclusive' then
    v_net := public.round2_half_up(v_post_discount / (1 + v_vat_rate));
  else
    v_net := v_post_discount;
  end if;

  -- ChannelFees = AggregatorCommission applied to the post-discount gross + the fixed
  -- PlatformFee (Req 2.4).
  v_commission_amt := public.round2_half_up(v_post_discount * v_commission.value / 100);
  v_platform_fee := public.round2_half_up(v_fee.value);
  v_channel_fees := v_commission_amt + v_platform_fee;

  -- ChannelMargin subtracts ALL fees; ContributionMargin excludes the fixed PlatformFee
  -- (Req 2.4, 2.5). channel_margin <= contribution_margin since PlatformFee >= 0.
  v_channel_margin := public.round2_half_up(v_net - v_a14_cost - v_channel_fees);
  v_contribution_margin := public.round2_half_up(v_net - v_a14_cost - v_commission_amt);

  -- KPIs are undefined (null) on a zero/absent OWN denominator; signed when negative
  -- (Req 3.1-3.6).
  if p_food_cost_denominator = 'channel_price' then
    v_fc_denom := v_gross;
  else
    v_fc_denom := v_net;
  end if;
  if v_fc_denom is null or v_fc_denom = 0 then
    v_food_cost_pct := null;
  else
    v_food_cost_pct := public.round2_half_up(v_a14_cost / v_fc_denom * 100);
  end if;

  if v_net is null or v_net = 0 then
    v_profit_pct := null;
    v_contribution_pct := null;
  else
    v_profit_pct := public.round2_half_up(v_channel_margin / v_net * 100);
    v_contribution_pct := public.round2_half_up(v_contribution_margin / v_net * 100);
  end if;

  -- Viability true when ChannelMargin < 0 strictly OR Profit_% < threshold strictly (Req 4.4).
  -- When Profit_% is undefined (NetRevenue zero/absent) only the ChannelMargin clause applies.
  v_viability := (v_channel_margin < 0)
    or (v_profit_pct is not null and v_profit_pct < v_threshold);

  -- Persist a DRAFT snapshot carrying provenance + a14_cost_basis_source (Req 2.9, 5.1, 5.7).
  -- Posting is a separate explicit step.
  insert into public.profitability_snapshot (status, menu_item_id, recipe_version_id,
    base_sales_type, sub_channel, brand_scope, site_code, costing_date, cost_basis,
    a14_cost_basis_source, a14_cost_basis, gross_revenue, net_revenue, channel_fees,
    channel_margin, contribution_margin, channel_food_cost_percent, profit_percent,
    contribution_percent, viability, provenance, created_by)
  values ('draft', p_menu_item_id, p_recipe_version_id, p_base_sales_type, p_sub_channel,
    p_brand_scope, case when p_scope = 'site' then p_site_code end, p_costing_date, p_cost_basis,
    jsonb_build_object('rpc', 'get_menu_cost', 'basis', p_cost_basis, 'source', v_basis),
    v_a14_cost, v_gross, v_net, v_channel_fees, v_channel_margin, v_contribution_margin,
    v_food_cost_pct, v_profit_pct, v_contribution_pct, v_viability,
    jsonb_build_object('channel', v_channel, 'sales_type', p_base_sales_type,
      'promo_discount', v_discount,
      'promo_discount_kind', case when v_discount_is_fixed then 'fixed' else 'percentage' end,
      'price_effective_date', v_price.effective_date,
      'commission_effective_date', v_commission.effective_date,
      'platform_fee_effective_date', v_fee.effective_date),
    v_actor)
  returning id into v_snapshot_id;

  -- Audit profitability_computed carrying the a14_basis_source (Req 6.1, 6.3).
  insert into public.channel_profitability_audit_log (event_type, entity_ref, brand_scope,
    site_code, channel, provenance, a14_basis_source, performed_by)
  values ('profitability_computed', v_snapshot_id, p_brand_scope,
    case when p_scope = 'site' then p_site_code end, v_channel,
    jsonb_build_object('costing_date', p_costing_date, 'cost_basis', p_cost_basis,
      'recipe_version_id', p_recipe_version_id, 'a14_cost_basis', v_a14_cost,
      'net_revenue', v_net, 'channel_margin', v_channel_margin,
      'contribution_margin', v_contribution_margin),
    jsonb_build_object('rpc', 'get_menu_cost', 'basis', p_cost_basis,
      'status', v_basis ->> 'status', 'snapshot_id', v_basis ->> 'snapshot_id'),
    v_actor);

  return v_snapshot_id;
end;
$$;

comment on function public.compute_channel_profitability(uuid, uuid, public.sales_type, public.channel_sub_channel, public.cost_scope, text, uuid, date, public.cost_basis, text, numeric, numeric, numeric, boolean) is
  'SECURITY DEFINER: re-checks is_costing_role() (42501), validates scope against A1, obtains the A14_Cost_Basis VERBATIM via get_menu_cost and FAILS CLOSED (channel_cost_unavailable) when unavailable/unposted (no snapshot, no default/zero cost), resolves ChannelPrice/AggregatorCommission/PlatformFee site-over-brand, computes post-discount gross -> NetRevenue (VAT removed before rounding) -> ChannelFees -> ChannelMargin (all fees) / ContributionMargin (excludes PlatformFee) -> KPIs (null on zero/absent own denominator) -> viability (2dp round-half-up), writes a DRAFT profitability_snapshot with provenance + a14_cost_basis_source, and audits profitability_computed (Req 2.1-2.10, 3.1-3.6, 6.1, 6.3).';
