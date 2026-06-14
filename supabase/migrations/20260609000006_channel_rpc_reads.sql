-- Channel Profitability (Module A15) — Input-resolution, profitability, ranking, and
-- audit read RPCs (RLS-scoped).
-- SECURITY INVOKER, set search_path = public, read-only RPCs that surface the persisted
-- A15 channel-revenue / profitability spine and the append-only audit log to callers:
--   * resolve_channel_input           — resolve the single channel input in effect
--                                       (site-over-brand), or a jsonb error identifying the
--                                       kind, Channel, and date when none applies; NEVER a
--                                       default or zero value (Req 1.7, 1.8, 1.9)
--   * get_channel_profitability        — read the computed/posted channel profitability
--                                       result + provenance for a MenuItem + Channel +
--                                       costing date (Req 2.9, 3.x)
--   * get_channel_ranking              — rank every offered Channel ASCENDING by ChannelMargin
--                                       (least to most profitable) with a canonical
--                                       channel-identifier tie-break, the viability flag,
--                                       channel_cost_unavailable markers (no rank), and an
--                                       empty ranking on zero channels (Req 4.1-4.7)
--   * get_channel_profitability_audit  — filterable, RLS-scoped read of the append-only
--                                       channel_profitability_audit_log (Req 6.1)
--
-- These are READS only: SECURITY INVOKER + STABLE so the existing RLS read policies
-- (20260609000002_channel_rls, gated TO authenticated, reusing A14's is_finance_reader() /
-- is_costing_role() over the C12 governance UNION) scope every returned row to the caller.
-- A caller with no access to a brand/site simply sees no rows — these functions add NO
-- authorization of their own beyond what RLS enforces, and write nothing.
--
-- resolve_channel_input wraps the shared public.resolve_channel_input_row (the SQL twin
-- defined in 20260609000004_channel_rpc_compute and also used by compute_channel_profitability),
-- inheriting its site-over-brand precedence; because both this RPC and resolve_channel_input_row
-- are SECURITY INVOKER, the inner select runs under the caller's RLS context
-- (channel_revenue_input_read), so an out-of-scope caller resolves to the same
-- no_input_in_effect error. Mirrors A14's resolve_cost_rate / get_cost_audit read-RPC jsonb
-- pattern (20260608000009, 20260608000011). Applies after 20260609000005
-- (post_profitability_snapshot), so the A15 enums, tables, audit log, RLS policies, the shared
-- resolver, and the write RPCs already exist; reuses A14/A3/C12 helpers — redefines none.
-- Conventions: lowercase SQL, public. schema, SECURITY INVOKER with set search_path = public,
-- jsonb returns via jsonb_build_object / jsonb_agg / to_jsonb, coalesced to '[]'::jsonb so an
-- empty/forbidden result is an empty array, never null.

-- =============================================================================
-- resolve_channel_input — resolve the single channel input in effect (Req 1.7, 1.8, 1.9)
-- Wraps the shared resolve_channel_input_row (site-over-brand precedence) and returns the
-- resolved input as jsonb when one covers p_computation_date; when none applies (or none is
-- visible under RLS) it returns a jsonb error object
-- { "error": "no_input_in_effect", "kind": ..., "channel": ..., "computation_date": ... } —
-- NEVER a default or zero value (Req 1.8). RLS on channel_revenue_input scopes which inputs are
-- visible (an out-of-scope input resolves to the same no_input_in_effect error).
-- =============================================================================

create or replace function public.resolve_channel_input(
  p_kind public.channel_input_kind,
  p_menu_item_id uuid,
  p_base_sales_type public.sales_type,
  p_sub_channel public.channel_sub_channel,
  p_scope public.cost_scope,
  p_site_code text,
  p_brand_scope uuid,
  p_computation_date date
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public as $$
declare
  v_row public.channel_revenue_input%rowtype;
  v_channel text := p_base_sales_type::text || ':' || coalesce(p_sub_channel::text, '');
begin
  -- The shared resolver RAISES check_violation when no input is in effect (or none is visible
  -- under RLS). Surface that as a jsonb error object identifying the kind, Channel, and date —
  -- never a default or zero value (Req 1.8).
  begin
    v_row := public.resolve_channel_input_row(
      p_kind, p_menu_item_id, p_base_sales_type, p_sub_channel,
      p_scope, p_site_code, p_brand_scope, p_computation_date);
  exception when check_violation then
    return jsonb_build_object(
      'error', 'no_input_in_effect',
      'kind', p_kind,
      'channel', v_channel,
      'computation_date', p_computation_date);
  end;

  return jsonb_build_object(
    'id', v_row.id,
    'kind', v_row.kind,
    'menu_item_id', v_row.menu_item_id,
    'base_sales_type', v_row.base_sales_type,
    'sub_channel', v_row.sub_channel,
    'scope', v_row.scope,
    'site_code', v_row.site_code,
    'brand_scope', v_row.brand_scope,
    'value', v_row.value,
    'vat_handling', v_row.vat_handling,
    'effective_date', v_row.effective_date,
    'effective_end', v_row.effective_end);
end;
$$;

comment on function public.resolve_channel_input(public.channel_input_kind, uuid, public.sales_type, public.channel_sub_channel, public.cost_scope, text, uuid, date) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): resolves the single channel_revenue_input in effect for a MenuItem + Channel + scope on a computation date via resolve_channel_input_row (site-over-brand precedence), returned as jsonb. When none applies (or none is visible under RLS) returns { error: no_input_in_effect, kind, channel, computation_date } — never a default/zero value. No side effects (Req 1.7, 1.8, 1.9).';

-- =============================================================================
-- get_channel_profitability — read the computed/posted channel profitability result (Req 2.9, 3.x)
-- Returns the most relevant profitability_snapshot for the subject (menu_item_id + Channel)
-- on p_costing_date, preferring a posted snapshot over a draft and the most-recently-created
-- within a status, as jsonb (full row including the derived margins, KPIs, provenance, and
-- a14_cost_basis_source). Returns null when no matching snapshot is visible to the caller. RLS
-- (profitability_snapshot_read) scopes visibility to the Finance/Costing gate over the C12
-- governance UNION.
-- =============================================================================

create or replace function public.get_channel_profitability(
  p_menu_item_id uuid,
  p_base_sales_type public.sales_type,
  p_sub_channel public.channel_sub_channel,
  p_costing_date date
)
returns jsonb
language sql
stable
security invoker
set search_path = public as $$
  select to_jsonb(s)
    from public.profitability_snapshot s
   where s.menu_item_id = p_menu_item_id
     and s.base_sales_type = p_base_sales_type
     and coalesce(s.sub_channel::text, '') = coalesce(p_sub_channel::text, '')
     and s.costing_date = p_costing_date
   -- Posted wins over draft; within a status the most-recently-created snapshot wins.
   order by case when s.status = 'posted' then 0 else 1 end, s.created_at desc
   limit 1;
$$;

comment on function public.get_channel_profitability(uuid, public.sales_type, public.channel_sub_channel, date) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): returns the profitability_snapshot (margins, KPIs, provenance, a14_cost_basis_source) for a MenuItem + Channel on a costing date, preferring posted over draft then most-recently-created, as jsonb. Null when not visible to the caller. No side effects (Req 2.9, 3.x).';

-- =============================================================================
-- get_channel_ranking — rank every offered Channel ascending by ChannelMargin (Req 4.1-4.7)
-- Derives the per-Channel results from the persisted profitability_snapshot rows (the
-- channel profitability computed by compute_channel_profitability — A15 does no cost math here
-- and never recomputes the A14 basis). For the MenuItem within the requested brand/site/date:
--   * each Channel with a computed snapshot is RANKED ascending by ChannelMargin (least to most
--     profitable) with a canonical channel-identifier (base_sales_type:sub_channel) tie-break,
--     carrying ChannelMargin / ContributionMargin / Profit_% / Channel_Food_Cost_% and the
--     viability flag (ChannelMargin < 0 strictly OR Profit_% < threshold strictly) (Req 4.1-4.4);
--   * each offered Channel (one with a ChannelPrice input in effect) that has NO computed
--     snapshot — its A14 basis was unavailable at compute time, so compute_channel_profitability
--     failed closed and wrote no snapshot — is returned with a channel_cost_unavailable marker
--     and NO rank position, never ranked with a default/zero cost (Req 4.5, consistent with Req 2.7);
--   * a MenuItem that offers no Channels yields an EMPTY ranking (not an error) (Req 4.6).
-- RLS on profitability_snapshot and channel_revenue_input scopes the result to the principal's
-- accessible Site_Codes (Req 4.7); the p_brand_scope / p_site_code arguments further narrow it.
-- A brand-wide (null site_code) row matches any requested site; a site-scoped row matches only
-- the requested site.
-- =============================================================================

create or replace function public.get_channel_ranking(
  p_menu_item_id uuid,
  p_brand_scope uuid,
  p_site_code text default null,
  p_costing_date date default null,
  p_viability_threshold numeric default 0
)
returns jsonb
language sql
stable
security invoker
set search_path = public as $$
  with scoped_snapshots as (
    -- The most relevant snapshot per Channel (posted over draft, then most-recently-created),
    -- scoped to the brand/site/date.
    select distinct on (s.base_sales_type, coalesce(s.sub_channel::text, ''))
           s.base_sales_type,
           s.sub_channel,
           s.base_sales_type::text || ':' || coalesce(s.sub_channel::text, '') as channel,
           s.channel_margin,
           s.contribution_margin,
           s.profit_percent,
           s.channel_food_cost_percent
      from public.profitability_snapshot s
     where s.menu_item_id = p_menu_item_id
       and s.brand_scope = p_brand_scope
       and (p_costing_date is null or s.costing_date = p_costing_date)
       and (p_site_code is null or s.site_code is null or s.site_code = p_site_code)
     order by s.base_sales_type, coalesce(s.sub_channel::text, ''),
              case when s.status = 'posted' then 0 else 1 end, s.created_at desc
  ),
  ranked as (
    select ss.channel,
           ss.base_sales_type,
           ss.sub_channel,
           ss.channel_margin,
           ss.contribution_margin,
           ss.profit_percent,
           ss.channel_food_cost_percent,
           -- Viability true when ChannelMargin < 0 strictly OR Profit_% < threshold strictly
           -- (Req 4.4); when Profit_% is undefined (null) only the ChannelMargin clause applies.
           (ss.channel_margin < 0
             or (ss.profit_percent is not null
                 and ss.profit_percent < coalesce(p_viability_threshold, 0))) as viability,
           -- Ascending by ChannelMargin (least to most profitable) with a canonical
           -- channel-identifier tie-break for a repeatable order (Req 4.1, 4.2).
           row_number() over (order by ss.channel_margin asc, ss.channel asc) as rank
      from scoped_snapshots ss
  ),
  offered_inputs as (
    -- Offered Channels = those with a ChannelPrice input in effect for the MenuItem/scope/date.
    select distinct
           ci.base_sales_type,
           ci.sub_channel,
           ci.base_sales_type::text || ':' || coalesce(ci.sub_channel::text, '') as channel
      from public.channel_revenue_input ci
     where ci.kind = 'channel_price'
       and ci.menu_item_id = p_menu_item_id
       and ci.brand_scope = p_brand_scope
       and (p_site_code is null or ci.site_code is null or ci.site_code = p_site_code)
       and (p_costing_date is null
            or (ci.effective_date <= p_costing_date
                and (ci.effective_end is null or ci.effective_end > p_costing_date)))
  ),
  unavailable as (
    -- An offered Channel with no computed snapshot ⇒ channel_cost_unavailable, no rank (Req 4.5).
    select oi.channel, oi.base_sales_type, oi.sub_channel
      from offered_inputs oi
     where not exists (
       select 1 from scoped_snapshots ss where ss.channel = oi.channel
     )
  )
  select jsonb_build_object(
    'menu_item_id', p_menu_item_id,
    'brand_scope', p_brand_scope,
    'site_code', p_site_code,
    'costing_date', p_costing_date,
    'viability_threshold', coalesce(p_viability_threshold, 0),
    'ranking', coalesce((
      select jsonb_agg(jsonb_build_object(
               'rank', r.rank,
               'channel', r.channel,
               'base_sales_type', r.base_sales_type,
               'sub_channel', r.sub_channel,
               'channel_margin', r.channel_margin,
               'contribution_margin', r.contribution_margin,
               'profit_percent', r.profit_percent,
               'channel_food_cost_percent', r.channel_food_cost_percent,
               'viability', r.viability)
             order by r.rank)
      from ranked r), '[]'::jsonb),
    'unavailable', coalesce((
      select jsonb_agg(jsonb_build_object(
               'channel', u.channel,
               'base_sales_type', u.base_sales_type,
               'sub_channel', u.sub_channel,
               'marker', 'channel_cost_unavailable')
             order by u.channel)
      from unavailable u), '[]'::jsonb),
    -- Least- and most-profitable Channels (the rank extremes); null when no Channel is ranked
    -- (an empty ranking — Req 4.3, 4.6).
    'least_profitable', (select r.channel from ranked r order by r.rank asc limit 1),
    'most_profitable', (select r.channel from ranked r order by r.rank desc limit 1)
  );
$$;

comment on function public.get_channel_ranking(uuid, uuid, text, date, numeric) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): ranks a MenuItem''s Channels ASCENDING by ChannelMargin (least to most profitable) from the persisted profitability_snapshot rows with a canonical channel-identifier tie-break, carrying ChannelMargin / ContributionMargin / Profit_% / Channel_Food_Cost_% and the viability flag (ChannelMargin < 0 strictly OR Profit_% < threshold strictly). Offered Channels lacking a computed snapshot (A14 basis unavailable) are returned with a channel_cost_unavailable marker and NO rank; a MenuItem with no Channels yields an empty ranking, not an error. Scoped to the principal''s accessible Site_Codes (Req 4.1-4.7).';

-- =============================================================================
-- get_channel_profitability_audit — filterable, RLS-scoped audit read (Req 6.1)
-- =============================================================================
-- Returns the channel_profitability_audit_log entries matching ANY combination of the supplied
-- filters using the `x is null or col = x` idiom (a null argument means "no filter on that
-- dimension"). Ordered performed_at desc (newest first). RLS on channel_profitability_audit_log
-- restricts the rows the caller may see (Finance/Costing gate over the governance UNION, plus
-- the per-entry site/brand visibility); the result is a jsonb array, coalesced to '[]' when empty.

create or replace function public.get_channel_profitability_audit(
  p_event_type public.channel_event_type default null,
  p_entity_ref uuid default null,
  p_brand_scope uuid default null,
  p_site_code text default null,
  p_channel text default null,
  p_performed_by text default null,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns jsonb
language sql
stable
security invoker
set search_path = public as $$
  select coalesce(
    jsonb_agg(to_jsonb(a) order by a.performed_at desc),
    '[]'::jsonb
  )
  from public.channel_profitability_audit_log a
  where (p_event_type is null or a.event_type = p_event_type)
    and (p_entity_ref is null or a.entity_ref = p_entity_ref)
    and (p_brand_scope is null or a.brand_scope = p_brand_scope)
    and (p_site_code is null or a.site_code = p_site_code)
    and (p_channel is null or a.channel = p_channel)
    and (p_performed_by is null or a.performed_by = p_performed_by)
    and (p_from is null or a.performed_at >= p_from)
    and (p_to is null or a.performed_at <= p_to);
$$;

comment on function public.get_channel_profitability_audit(public.channel_event_type, uuid, uuid, text, text, text, timestamptz, timestamptz) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): filterable read of the append-only channel_profitability_audit_log matching any combination of the supplied filters (event_type, entity_ref, brand_scope, site_code, channel, performed_by, date range), newest first. RLS decides visible rows; returns a jsonb array, ''[]'' when empty (Req 6.1).';
