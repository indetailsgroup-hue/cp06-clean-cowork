-- Agent Artifact Type Alignment for Fact Drift / Finding Reports
-- Depends on:
--   20260404152000_agent_orchestration_control_plane_foundation.sql

alter type public.agent_artifact_type add value if not exists 'fact_drift_report';
alter type public.agent_artifact_type add value if not exists 'finding_report';