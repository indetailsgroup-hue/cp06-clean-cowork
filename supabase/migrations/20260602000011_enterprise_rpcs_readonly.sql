-- Enterprise Structure & Topology (Module A1) — Read-Only RPCs
-- Creates read-only functions for hierarchy, topology completeness, and site_codes export
-- Uses SECURITY INVOKER so RLS is respected for all queries
-- Covers Requirements: 6.4, 5.6, 8.6, 10.1, 10.2

-- =============================================================================
-- Function: get_location_hierarchy
-- Returns location tree structure via recursive CTE
-- Only includes active locations, ordered by depth_level then location_name
-- If p_root_id is provided, starts from that node; otherwise starts from roots
-- =============================================================================

create or replace function public.get_location_hierarchy(p_root_id uuid default null)
returns table (
  location_id uuid,
  site_code text,
  location_name text,
  location_type public.location_type,
  parent_location_id uuid,
  depth_level integer
)
language sql stable security invoker as $$
  with recursive tree as (
    select l.id, l.site_code, l.location_name, l.location_type, l.parent_location_id, 0 as depth_level
    from public.locations l
    where case
      when p_root_id is not null then l.id = p_root_id
      else l.parent_location_id is null
    end
    and l.is_active = true

    union all

    select l.id, l.site_code, l.location_name, l.location_type, l.parent_location_id, t.depth_level + 1
    from public.locations l
    join tree t on l.parent_location_id = t.id
    where l.is_active = true
  )
  select t.id, t.site_code, t.location_name, t.location_type, t.parent_location_id, t.depth_level
  from tree t
  order by t.depth_level, t.location_name;
$$;

-- =============================================================================
-- Function: get_topology_completeness
-- Computes completeness percentage and missing node types per kitchen-type location
-- central_kitchen requires: prep_station, cook_station, assembly_station, storage_zone (4)
-- branch_kitchen requires: prep_station, cook_station, assembly_station (3)
-- Only considers active locations and active kitchen_nodes
-- =============================================================================

create or replace function public.get_topology_completeness()
returns table (
  location_id uuid,
  site_code text,
  location_name text,
  location_type public.location_type,
  completeness_pct numeric,
  missing_node_types text[]
)
language sql stable security invoker as $$
  with required_types as (
    select 'central_kitchen'::public.location_type as lt, array['prep_station', 'cook_station', 'assembly_station', 'storage_zone']::text[] as required
    union all
    select 'branch_kitchen'::public.location_type, array['prep_station', 'cook_station', 'assembly_station']::text[]
  ),
  location_nodes as (
    select l.id, l.site_code, l.location_name, l.location_type,
      array_agg(distinct kn.node_type::text) filter (where kn.id is not null and kn.is_active) as present_types
    from public.locations l
    left join public.kitchen_nodes kn on kn.location_id = l.id
    where l.is_active = true
      and l.location_type in ('central_kitchen', 'branch_kitchen')
    group by l.id, l.site_code, l.location_name, l.location_type
  )
  select
    ln.id,
    ln.site_code,
    ln.location_name,
    ln.location_type,
    round(
      (select count(*) from unnest(coalesce(ln.present_types, array[]::text[])) pt
       where pt = any(rt.required))::numeric
      / array_length(rt.required, 1)::numeric * 100, 1
    ) as completeness_pct,
    (select array_agg(r) from unnest(rt.required) r
     where r != all(coalesce(ln.present_types, array[]::text[]))) as missing_node_types
  from location_nodes ln
  join required_types rt on rt.lt = ln.location_type
  order by completeness_pct asc, ln.location_name;
$$;

-- =============================================================================
-- Function: get_active_site_codes
-- Returns active site_codes with company_id and location_type for C12 integration
-- Simple query on active locations, ordered by site_code
-- =============================================================================

create or replace function public.get_active_site_codes()
returns table (
  site_code text,
  company_id uuid,
  location_type public.location_type
)
language sql stable security invoker as $$
  select l.site_code, l.company_id, l.location_type
  from public.locations l
  where l.is_active = true
  order by l.site_code;
$$;
