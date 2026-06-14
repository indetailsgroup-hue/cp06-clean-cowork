# Requirements Document

## Introduction

This document defines requirements for the **Channel Profitability (Module A15)** — the TCCK module that computes **per-sales-channel profitability** for menu items and recipe versions by combining a **governed cost basis from A14 Costing Engine** with **channel revenue inputs** (selling price, aggregator commission, platform fees, promo/discount, VAT handling). A15 answers the operator question: *for this menu item, which sales channel actually makes money once the aggregator takes its cut?* It surfaces per-channel margin, contribution margin, channel Food_Cost_% and Profit_%, a ranking of least-to-most profitable channels per menu item, and a channel viability flag when a channel's margin falls below a threshold.

A15 is a **Wave-2 (PRD Phase 2)** capability and the direct consumer of the A14 `costing-engine` module's posted cost snapshots and read RPCs (just shipped). A15 produces channel profitability results that downstream executive dashboards consume.

The module follows the TCCK governance principles already established by the shipped modules (A1, C12, A3 Recipe / BOM Management, A14 Costing Engine):

- **A15 does revenue/commission math, not cost math.** A14 owns the StandardCost, ActualCost, Menu_Cost (including packaging per Sales_Type), and all costing computation. A15 **consumes** the A14 cost basis through A14's read RPCs (`public.get_menu_cost`, `public.get_standard_cost`, `public.get_actual_cost`) and posted cost snapshots **verbatim**, then applies revenue, commission, fee, discount, and VAT math to derive channel profitability. A15 **never recomputes** standard or actual cost itself and owns **no** cost-rate, explosion, or recipe/BOM data.
- **Fail closed on a missing or unposted cost basis.** IF the A14 cost basis required for a channel computation is missing, unposted, or unavailable, A15 must not fabricate a zero or default cost — it raises a hard error / emits an explicit `channel_cost_unavailable` outcome and produces no channel profitability result for that subject.
- **KPIs are undefined on a zero or absent denominator.** Channel Food_Cost_%, Profit_%, and Contribution_% are reported as undefined (null) whenever the denominator (selling price or net revenue) is zero or absent, mirroring A14's KPI semantics — never divided by zero, never reported as zero.
- **Channel-revenue inputs are effective-dated and overlap-free.** ChannelPrice, AggregatorCommission, and PlatformFee inputs each carry an effective window so that for any computation date exactly one input is in effect for a given menu item, channel, and scope — identical to A14's effective-dated cost-rate discipline.
- **Posted profitability snapshots are immutable once posted.** A posted ProfitabilitySnapshot is a permanent historical record; corrections append a new snapshot, never an in-place overwrite — mirroring A14.
- **Full append-only audit trail** for every privileged mutation (input creation, computation, posting).

A15 builds strictly on the shipped foundation and does not redefine the auth, topology, master-data, recipe, or costing models:

- **A1 (Enterprise Structure & Topology)** owns the canonical site list. A15 treats `public.get_active_site_codes()` — which returns `(site_code, company_id, location_type)` for active locations — as the only source of valid Site_Codes and brand/site scope.
- **A3 (Recipe / BOM Management)** owns the `sales_type` enum (`dine_in`, `delivery`, `takeaway`) and packaging. A15 **references** the A3 `sales_type` as the base channel dimension; aggregator-platform sub-channels (e.g. GrabFood, LINEMAN, Robinhood) are A15-owned refinements of a base Sales_Type. A15 owns **no** recipe/BOM or packaging data.
- **A14 (Costing Engine)** owns cost rates, cost snapshots, Menu_Cost, and all costing math. A15 **consumes** the A14 read RPCs and posted snapshots verbatim and owns **no** cost computation.
- **C12 (Security & Access Federation)** owns roles and Site_Codes. A15 reuses the existing helpers `public.current_app_roles()`, `public.has_any_app_role(text[])`, `public.has_site_access(text)`, `public.is_governance_role()`, and `public.resolve_actor()`. A15's domain personas (Finance, Costing, Approval) map onto the C12 role set (admin, operations, finance, executive_owner are governance roles).
- **Executive dashboards** are a downstream integration seam, not owned by this module. A15 produces the channel profitability results those dashboards consume.

A15 owns **only** its channel-revenue input tables (ChannelPrice, AggregatorCommission, PlatformFee) and its profitability snapshot/result tables. It must not modify the legacy client-side util `src/utils/appDataCosting.ts`, which is superseded by A14.

A15 migrations use the **`20260609000000+`** timestamp prefix so they apply **after** costing-engine (`20260608*`), because A15 depends on the A14 cost read RPCs and posted snapshots, the C12 helpers, A1's `get_active_site_codes()`, and the A3 `sales_type` enum.

Reads are RLS-scoped: a Branch_Role principal reads channel profitability data only for Site_Codes they have access to; Governance_Roles read across all sites, subject to Finance/Costing role gating. The read predicate is the **UNION** `public.is_governance_role() OR has_brand_site_access(brand_scope)` — governance **overrides** branch scope, never an intersection — plus a Finance/Costing role gate, identical to the A14 pattern. All writes flow through SECURITY DEFINER RPCs that re-check the caller's role FIRST (denying with `42501`) and resolve the actor via `public.resolve_actor()`. All input, computation, and posting activity is recorded in an append-only audit log.

## Glossary

- **Channel_Profitability**: the Channel Profitability module (A15) — the system that owns channel-revenue inputs, channel profitability computation, profitability snapshots, channel ranking, and channel viability flagging.
- **Site_Code**: the unique identifier of a Location from A1 (format `{CITY}-{AREA}-{SEQ}`, e.g. `BKK-SILOM-01`). Used as the RLS realm boundary. The canonical set of valid Site_Codes is the output of `public.get_active_site_codes()`.
- **Active_Site_Code**: a Site_Code present in `public.get_active_site_codes()` (a Location with `is_active = true`).
- **Brand_Scope**: the company/brand topology element from A1 (`company_id`) to which a profitability record belongs, used together with Site_Code for RLS scoping.
- **Branch_Role**: a C12 role whose access is restricted to specific Site_Codes (`branch_manager`, `branch_operator`).
- **Governance_Role**: a C12 role that may read across all Site_Codes (`admin`, `operations`, `finance`, `executive_owner`), recognized by `public.is_governance_role()`.
- **Finance_Role**: any role permitted to read channel profitability data and post ProfitabilitySnapshots — `finance` plus `admin`, mapping the Finance / Ops Director personas onto the C12 role set.
- **Costing_Role**: a role permitted to create channel-revenue inputs and compute and post ProfitabilitySnapshots — `finance`, `operations`, or `admin`.
- **Approval_Role**: a governance role permitted to approve a privileged channel-profitability action where a governance gate requires it, recognized by `public.is_governance_role()`.
- **Sales_Type**: the base channel/serving dimension of a MenuItem from A3 (`dine_in`, `delivery`, `takeaway`); the base from which A15 Channels are derived. Sourced from A3; not owned by A15.
- **Channel**: a distinct route to market for a MenuItem, identified by a base Sales_Type plus an optional Sub_Channel; the unit at which A15 computes profitability.
- **Sub_Channel**: an A15-owned refinement of a base Sales_Type identifying an aggregator platform or first-party route (e.g. `grabfood`, `lineman`, `robinhood`, `line_oa`, `first_party`), each carrying its own commission and fee profile.
- **A14_Cost_Basis**: the cost figure A15 consumes from A14 for a MenuItem / RecipeVersion and Sales_Type — obtained verbatim from `public.get_menu_cost`, `public.get_standard_cost`, or `public.get_actual_cost`, or a posted A14 cost snapshot — and used as COGS. A15 never recomputes this figure.
- **Cost_Basis_Selector**: the choice of which A14 basis (standard or actual) and which A14 read RPC supplies the A14_Cost_Basis for a computation.
- **Channel_Cost_Unavailable**: the explicit fail-closed outcome A15 emits when the required A14_Cost_Basis is missing, unposted, or otherwise unavailable; A15 produces no profitability result and substitutes no default or zero cost.
- **ChannelPrice**: the effective-dated selling price of a MenuItem on a specific Channel, expressed in currency per unit, exclusive or inclusive of VAT per the VAT_Handling flag. Owned by A15.
- **AggregatorCommission**: the effective-dated commission an aggregator Sub_Channel charges, expressed as a percentage rate of gross channel revenue (e.g. ~30% for GrabFood / LINEMAN). Owned by A15.
- **PlatformFee**: an effective-dated fixed or per-order fee charged by a Channel (e.g. a per-order platform fee), expressed in currency. Owned by A15.
- **Promo_Discount**: a price reduction applied to a Channel computation, expressed as a percentage or fixed amount, reducing gross channel revenue.
- **VAT_Handling**: the flag governing whether a ChannelPrice is VAT-inclusive or VAT-exclusive and how VAT is removed to derive NetRevenue.
- **Effective_Dated_Input**: a ChannelPrice, AggregatorCommission, or PlatformFee that carries an Effective_Date and an optional Effective_End, so that for any computation date exactly one input is in effect for a given MenuItem, Channel, and scope.
- **Input_Resolution**: the selection, for a given MenuItem, Channel, scope, and computation date, of the single Effective_Dated_Input whose effective window covers that date.
- **GrossRevenue**: the ChannelPrice for a Channel before commission, fees, discount, and VAT removal.
- **NetRevenue**: GrossRevenue after removing VAT (per VAT_Handling) and Promo_Discount; the revenue base against which channel profitability is measured.
- **ChannelFees**: the total of AggregatorCommission (applied to gross channel revenue) and PlatformFee for a Channel computation.
- **ChannelMargin**: for a Channel, `NetRevenue − A14_Cost_Basis − ChannelFees`; the absolute per-unit channel profit.
- **ContributionMargin**: NetRevenue less the variable costs attributable to the Channel (A14_Cost_Basis plus variable ChannelFees); the margin available to cover fixed costs.
- **Channel_Food_Cost_Percent**: the ratio of A14_Cost_Basis (COGS) to the ChannelPrice / NetRevenue for a Channel, expressed as a percentage; undefined when the denominator is zero or absent.
- **Profit_Percent**: ChannelMargin expressed as a percentage of NetRevenue; undefined when NetRevenue is zero or absent.
- **Contribution_Percent**: ContributionMargin expressed as a percentage of NetRevenue; undefined when NetRevenue is zero or absent.
- **Channel_Ranking**: the ordering of a MenuItem's Channels from least to most profitable by ChannelMargin (or Profit_Percent), identifying the least-profitable and most-profitable Channel.
- **Channel_Viability**: a flag set when a Channel's ChannelMargin is negative or falls below a configured viability threshold, signalling that the Channel erodes profit for the MenuItem.
- **ProfitabilitySnapshot**: a posted channel-profitability result for a MenuItem / RecipeVersion, Channel, scope, and computation date, capturing the A14_Cost_Basis used, the resolved revenue inputs, the derived NetRevenue, ChannelMargin, ContributionMargin, the KPIs, and full Provenance.
- **Posted_Snapshot**: a ProfitabilitySnapshot whose status is `posted`; a Posted_Snapshot is immutable and may not be edited or deleted.
- **Provenance**: the set of references that fully explains a profitability figure — the MenuItem / RecipeVersion, the Channel and Sub_Channel, the Sales_Type, the computation date, the A14_Cost_Basis source (which A14 RPC / snapshot and basis), and the resolved ChannelPrice, AggregatorCommission, and PlatformFee effective dates.
- **Profitability_Audit_Log**: an append-only audit table recording every channel-revenue input creation, profitability computation, and snapshot posting.

## Requirements

### Requirement 1: Effective-Dated Channel-Revenue Inputs

**User Story:** As a Costing analyst, I want effective-dated channel prices, aggregator commissions, and platform fees per menu item, channel, and scope, so that channel profitability always resolves a single, unambiguous revenue input for any computation date.

#### Acceptance Criteria

1. WHEN a Costing_Role principal creates a ChannelPrice, AggregatorCommission, or PlatformFee, THE Channel_Profitability SHALL persist the Effective_Dated_Input with a generated UUID, a MenuItem reference, a Channel (a base Sales_Type plus an optional Sub_Channel), a scope (a Site_Code validated against `public.get_active_site_codes()` or an explicit brand-wide scope), the input value, an Effective_Date, an optional Effective_End, the actor via `public.resolve_actor()`, and a created_at timestamp.
2. IF an Effective_Dated_Input references a Site_Code that is not present in `public.get_active_site_codes()`, THEN THE Channel_Profitability SHALL reject the creation and return an error indicating the Site_Code is unknown in the A1 active-site source.
3. IF an Effective_Dated_Input is created whose effective window overlaps an existing input of the same kind for the same MenuItem, Channel, and scope such that two inputs would be simultaneously in effect, THEN THE Channel_Profitability SHALL reject the creation and return an error indicating an overlapping effective window.
4. IF an Effective_Dated_Input is created whose Effective_End is present and is on or before its Effective_Date, THEN THE Channel_Profitability SHALL reject the creation and return an error indicating the effective window is ill-ordered (the window is half-open `[Effective_Date, Effective_End)` with an exclusive end).
5. IF a ChannelPrice or PlatformFee value is negative, or an AggregatorCommission rate falls outside the inclusive range 0 through 100 percent, THEN THE Channel_Profitability SHALL reject the creation and return a validation error.
6. IF a site-scoped Effective_Dated_Input omits a Site_Code, or a brand-wide Effective_Dated_Input carries a Site_Code, THEN THE Channel_Profitability SHALL reject the creation and return a scope-coherence error.
7. WHEN Input_Resolution is requested for a MenuItem, Channel, scope, and computation date, THE Channel_Profitability SHALL select the single Effective_Dated_Input of the requested kind whose Effective_Date is on or before the computation date and whose Effective_End is absent or strictly after the computation date.
8. IF no Effective_Dated_Input of a required kind is in effect for a MenuItem, Channel, scope, and computation date during Input_Resolution, THEN THE Channel_Profitability SHALL return an error identifying the input kind, the Channel, and the computation date, and SHALL NOT substitute a default or zero value.
9. THE Channel_Profitability SHALL deterministically resolve exactly one Effective_Dated_Input by preferring a Site_Code-scoped input over a brand-wide input WHERE both are in effect for the same MenuItem, Channel, kind, and computation date.

### Requirement 2: Channel Profitability Computation from the A14 Cost Basis

**User Story:** As a Finance manager, I want per-channel profitability computed from the A14 cost basis plus channel revenue inputs, so that I can see what each sales channel actually earns without A15 recomputing cost.

#### Acceptance Criteria

1. WHEN a Costing_Role principal requests a channel profitability computation for a MenuItem / RecipeVersion, a Channel, a scope, and a computation date, THE Channel_Profitability SHALL obtain the A14_Cost_Basis verbatim by calling the selected A14 read RPC (`public.get_menu_cost`, `public.get_standard_cost`, or `public.get_actual_cost`) or by reading a posted A14 cost snapshot, and SHALL NOT recompute standard or actual cost itself.
2. WHEN the A14_Cost_Basis is obtained and the required ChannelPrice, AggregatorCommission, and PlatformFee are resolved per Requirement 1, THE Channel_Profitability SHALL compute post-discount gross channel revenue by reducing GrossRevenue (the ChannelPrice) by the Promo_Discount.
3. WHEN VAT_Handling is VAT-inclusive, THE Channel_Profitability SHALL derive NetRevenue by dividing the post-discount gross channel revenue by (1 + the applicable VAT rate); WHEN VAT_Handling is VAT-exclusive, THE Channel_Profitability SHALL treat the post-discount gross channel revenue as NetRevenue without removing VAT.
4. THE Channel_Profitability SHALL compute ChannelFees as the AggregatorCommission applied to the post-discount gross channel revenue plus the fixed PlatformFee, and ChannelMargin as `NetRevenue − A14_Cost_Basis − ChannelFees` (subtracting all fees, both the variable AggregatorCommission and the fixed PlatformFee).
5. THE Channel_Profitability SHALL compute ContributionMargin as NetRevenue less the A14_Cost_Basis and the variable AggregatorCommission only, explicitly excluding the fixed PlatformFee.
6. THE Channel_Profitability SHALL round all monetary outputs to 2 decimal places (round-half-up) in the computation currency, applying VAT removal before rounding.
7. IF the required A14_Cost_Basis is missing, unposted, or otherwise unavailable, THEN THE Channel_Profitability SHALL fail closed by producing no profitability result and writing no ProfitabilitySnapshot, emitting an explicit Channel_Cost_Unavailable outcome that identifies the MenuItem and Sales_Type, and SHALL NOT substitute a default or zero cost.
8. THE Channel_Profitability SHALL use the A14_Cost_Basis exactly as returned by A14 and SHALL NOT alter, re-derive, or recompute the cost figure.
9. THE Channel_Profitability SHALL record, for each computation, the Provenance comprising the MenuItem / RecipeVersion, the Channel and Sub_Channel, the Sales_Type, the computation date, the A14_Cost_Basis source and basis, and the resolved ChannelPrice, AggregatorCommission, and PlatformFee effective dates.
10. THE Channel_Profitability SHALL produce a deterministic profitability result for a given A14_Cost_Basis and a given set of resolved channel-revenue inputs.

### Requirement 3: Channel Profitability KPIs (Undefined on Zero Denominator)

**User Story:** As a Finance manager, I want channel Food_Cost_%, Profit_%, and Contribution_% per channel, so that I can compare channel economics without ever seeing a divide-by-zero artifact.

#### Acceptance Criteria

1. WHEN a profitability result is computed for a Channel, THE Channel_Profitability SHALL compute Channel_Food_Cost_Percent as the A14_Cost_Basis divided by the configured basis denominator (NetRevenue or ChannelPrice, exactly one basis applied per computation) multiplied by 100.
2. WHEN a profitability result is computed for a Channel, THE Channel_Profitability SHALL compute Profit_Percent as the ChannelMargin divided by NetRevenue multiplied by 100, and Contribution_Percent as the ContributionMargin divided by NetRevenue multiplied by 100.
3. IF the denominator (the ChannelPrice or NetRevenue) for Channel_Food_Cost_Percent is zero or absent, THEN THE Channel_Profitability SHALL report Channel_Food_Cost_Percent as undefined rather than dividing by zero.
4. IF NetRevenue is zero or absent, THEN THE Channel_Profitability SHALL report Profit_Percent and Contribution_Percent as undefined rather than dividing by zero.
5. WHILE a KPI's specific denominator is non-zero and negative, THE Channel_Profitability SHALL report a defined, signed percentage for that KPI rather than undefined, where a KPI's undefined status is strictly dependent on its own denominator being zero or absent, independent of any other variable.
6. THE Channel_Profitability SHALL represent an undefined KPI as null, and SHALL NOT report 0, NaN, or Infinity, applying the same undefined-on-zero-denominator semantics as A14.

### Requirement 4: Channel Ranking and Viability Flag

**User Story:** As an Ops Director, I want each menu item's channels ranked from least to most profitable with unviable channels flagged, so that I can decide channel pricing, promo, and whether to push customers to first-party channels.

#### Acceptance Criteria

1. WHEN a Finance_Role principal requests a Channel_Ranking for a MenuItem, a scope, and a computation date, THE Channel_Profitability SHALL compute the profitability of every Channel offered for that MenuItem and SHALL return the Channels ordered ascending from least to most profitable by ChannelMargin.
2. WHERE two Channels have equal ChannelMargin, THE Channel_Profitability SHALL break the tie deterministically by ascending canonical channel identifier, guaranteeing a repeatable ordering.
3. WHEN a Channel_Ranking is returned, THE Channel_Profitability SHALL identify the least-profitable Channel and the most-profitable Channel and SHALL include for each ranked Channel the ChannelMargin, ContributionMargin, Profit_Percent, and Channel_Food_Cost_Percent.
4. WHEN a Channel_Ranking is computed, THE Channel_Profitability SHALL set the Channel_Viability flag true for a Channel WHERE its ChannelMargin is strictly less than 0 OR its Profit_Percent is strictly less than the configured viability threshold, and false otherwise.
5. IF the A14_Cost_Basis for any Channel in a requested Channel_Ranking is unavailable, THEN THE Channel_Profitability SHALL return that Channel with an explicit Channel_Cost_Unavailable marker and without a ChannelMargin-based rank position, and SHALL NOT rank it using a default or zero cost, consistent with Requirement 2.
6. IF a MenuItem offers no Channels for the requested scope and date, THEN THE Channel_Profitability SHALL return an empty Channel_Ranking without raising an error.
7. THE Channel_Profitability SHALL scope the Channel_Ranking result to the Site_Codes the requesting principal may access per Requirement 7.

### Requirement 5: Posted Profitability Snapshot Immutability

**User Story:** As a compliance officer, I want posted channel profitability snapshots to be permanent, so that historical channel margins can never be silently altered.

#### Acceptance Criteria

1. WHEN a Costing_Role principal posts a ProfitabilitySnapshot, THE Channel_Profitability SHALL set its status to `posted`, record the actor via `public.resolve_actor()` and a posted_at timestamp, capture the A14_Cost_Basis used, the resolved revenue inputs, the derived margins and KPIs, and the Provenance, and treat the snapshot as an immutable Posted_Snapshot thereafter.
2. IF any principal (including service_role, since the guard is a database trigger rather than RLS) attempts to UPDATE any frozen field of a Posted_Snapshot (status, A14_Cost_Basis, resolved revenue inputs, derived margins, KPIs, posted_at, actor, or Provenance), THEN THE Channel_Profitability SHALL reject the operation and return an error indicating posted snapshots are immutable.
3. IF any principal attempts to DELETE a Posted_Snapshot, THEN THE Channel_Profitability SHALL reject the operation and return an error indicating posted snapshots are immutable.
4. WHERE an UPDATE to a Posted_Snapshot changes no frozen field (for example a no-op updated_at touch), THE Channel_Profitability SHALL permit it.
5. WHEN a correction to a Posted_Snapshot is required, THE Channel_Profitability SHALL create a new ProfitabilitySnapshot in `draft` status that references the original Posted_Snapshot and SHALL NOT modify the original in place.
6. THE Channel_Profitability SHALL retain every Posted_Snapshot as a permanent historical record regardless of subsequent recomputation.
7. WHILE a ProfitabilitySnapshot's status is `draft`, THE Channel_Profitability SHALL allow a Costing_Role principal to UPDATE, DELETE, recompute, and replace it, and upon transition to `posted` SHALL apply criteria 5.1 through 5.4.

### Requirement 6: Channel Profitability Audit Trail

**User Story:** As a compliance officer, I want an immutable record of every channel-revenue input, profitability computation, and snapshot posting, so that I can trace who set any channel input or produced any margin figure and when.

#### Acceptance Criteria

1. WHEN a ChannelPrice, AggregatorCommission, or PlatformFee is created, a profitability result is computed, or a ProfitabilitySnapshot is posted, THE Channel_Profitability SHALL record a Profitability_Audit_Log entry containing the event_type, the affected entity reference, the Brand_Scope and any Site_Code, the Channel, the Provenance, performed_by (via `public.resolve_actor()`), and performed_at (UTC timestamp).
2. THE Channel_Profitability SHALL store Profitability_Audit_Log entries in an append-only table that rejects UPDATE and DELETE operations.
3. WHEN a profitability result is recorded against an A14_Cost_Basis, THE Channel_Profitability SHALL record in the Profitability_Audit_Log the A14_Cost_Basis source (which A14 RPC or snapshot and basis) used.
4. THE Channel_Profitability SHALL ensure every posted channel margin figure is traceable through the Profitability_Audit_Log to the A14_Cost_Basis, the resolved revenue inputs, and the actor that produced it.

### Requirement 7: RLS and Authorization Scoping

**User Story:** As a security admin, I want channel profitability data restricted to the right roles and sites, so that only Finance and Costing roles read profitability data and branch principals see only their own sites.

#### Acceptance Criteria

1. THE Channel_Profitability SHALL restrict all read access to channel profitability data to principals satisfying `public.has_any_app_role()` for a Finance_Role or Costing_Role, evaluated through C12 helpers, and SHALL deny read access to principals lacking those roles.
2. WHEN a Branch_Role principal reads channel profitability data, THE Channel_Profitability SHALL return only records whose Site_Code satisfies `public.has_site_access(site_code)`, and WHEN a Governance_Role principal reads channel profitability data, THE Channel_Profitability SHALL return records across all Site_Codes via the UNION predicate `public.is_governance_role() OR has_brand_site_access(brand_scope)` subject to criterion 7.1, such that governance access overrides branch scope rather than intersecting it.
3. THE Channel_Profitability SHALL route every write (channel-revenue input creation, profitability computation, and snapshot posting) through a SECURITY DEFINER RPC that re-checks the caller's role via C12 helpers FIRST and resolves the actor via `public.resolve_actor()`, and SHALL expose no authenticated insert or update policy on its tables.
4. IF a principal who is not a Costing_Role attempts to create a channel-revenue input or post a ProfitabilitySnapshot, THEN THE Channel_Profitability SHALL reject the operation and return an authorization error with SQLSTATE `42501`.
5. THE Channel_Profitability SHALL validate every Site_Code referenced by a channel profitability record against `public.get_active_site_codes()` and SHALL NOT maintain an independent list of Site_Codes.
6. THE Channel_Profitability SHALL record every privileged mutation in the append-only Profitability_Audit_Log via a BEFORE UPDATE/DELETE trigger that rejects modification of audit entries, consistent with Requirement 6.

### Requirement 8: Consumption Boundary with A14, A3, and A1

**User Story:** As an architect, I want A15 to consume the A14 cost contract and A3 sales types without redefining them, so that ownership stays clean and A15 owns only its channel-revenue and profitability data.

#### Acceptance Criteria

1. THE Channel_Profitability SHALL obtain all cost figures exclusively through the A14 read RPCs (`public.get_menu_cost`, `public.get_standard_cost`, `public.get_actual_cost`) or posted A14 cost snapshots, and SHALL own no cost-rate, explosion, recipe, or BOM data.
2. THE Channel_Profitability SHALL reference the A3 `sales_type` enum as the base Channel dimension and SHALL define Sub_Channels only as A15-owned refinements of a base Sales_Type, without redefining or mutating the A3 `sales_type` enum or packaging.
3. THE Channel_Profitability SHALL validate every Site_Code and Brand_Scope against `public.get_active_site_codes()` (A1) and SHALL maintain no independent site or brand list.
4. THE Channel_Profitability SHALL own only its ChannelPrice, AggregatorCommission, PlatformFee input tables and its ProfitabilitySnapshot / result tables, and SHALL perform no cost recomputation.
5. THE Channel_Profitability SHALL produce channel profitability results that downstream executive dashboards consume, and SHALL treat the legacy `src/utils/appDataCosting.ts` util as superseded, neither modifying nor depending on it.
6. THE Channel_Profitability SHALL apply migrations using the `20260609000000` or later timestamp prefix so that A15 migrations apply after the costing-engine (`20260608*`) migrations.
