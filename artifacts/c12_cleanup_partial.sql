-- Drop any partial C12 objects left by an interrupted reset, so the C12
-- migrations can be applied cleanly. C12 enum/helper names are C12-exclusive.
drop function if exists public.is_access_admin() cascade;
drop function if exists public.is_federation_read_only_governance() cascade;
drop type if exists public.federation_event_type cascade;
drop type if exists public.review_decision cascade;
drop type if exists public.access_review_status cascade;
drop type if exists public.grant_request_status cascade;
drop type if exists public.grant_status cascade;
drop type if exists public.resource_class cascade;
drop type if exists public.permission_level cascade;
drop type if exists public.role_category cascade;
select 'cleaned' as status;
