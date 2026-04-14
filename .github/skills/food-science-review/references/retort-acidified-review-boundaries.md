# Retort And Acidified Review Boundaries

Use this reference when the review involves shelf-stable, reduced-oxygen, retorted, or acidified products.

## 1. Do Not Universalize Conditional Thresholds

The following thresholds are valid only when the product safety path actually depends on them:

1. `equilibrium pH <4.6` for acidified-food logic
2. `a_w <0.85` for products that rely on low water activity as a validated hurdle
3. scheduled retort lethality or `F0` requirements for retorted / LACF systems

Do not rewrite these as global laws for every recipe or every family in the system.

When canon and evidence are silent, require a validated product-specific spec instead of inventing a universal number.

## 2. What Counts As Sufficient Safety Evidence

Do not allow a `Safe For Production` verdict unless the candidate package or report points to the evidence needed for its claimed safety path.

Minimum examples:

1. Acidified path:
   - equilibrium pH target band
   - measurement method and calibrated meter
   - hold/equilibration plan
   - batch or validation evidence
2. Low-a_w path:
   - target band and method
   - device and sampling plan
   - product-specific release rule
3. Retort / LACF path:
   - scheduled process basis
   - heat-penetration or cold-point evidence
   - package geometry/context
   - actual lethality target and validation

If the report still lists missing thermal graphs, missing equilibrium pH validation, missing emulsion-stability validation, or missing zoning evidence, the verdict must stay below `Safe For Production`.

## 3. Common Review Traps

### Trap A: Proposed CAPA Presented As Closed Control

Bad pattern:

`We will add stabilizers and homogenization, therefore the retort process is safe for production.`

Why it is wrong:

1. This converts a proposal into a validated control without supporting evidence.
2. Formulation changes can add new hazards such as allergen or label impact.
3. Thermal behavior still needs validation in the final matrix.

Preferred review language:

`Proposed CAPA may reduce emulsion-separation risk, but production readiness still depends on formulation-specific validation, allergen/identity review, and heat-penetration evidence in the final pack.`

### Trap B: Premium Tooling Presented As Mandatory Law

Bad pattern:

`ISO 22000 / FSMA therefore require IoT, AI QC, and cloud FSMS.`

Why it is wrong:

1. These standards are outcome-based and control-based.
2. IoT or AI may be a strong implementation choice, but not an automatic legal requirement.
3. In this repo, those capabilities are phased as maturity improvements rather than minimum baseline for every lane.

Preferred review language:

`Automated monitoring can strengthen control verification and traceability, but the standard itself should be cited as requiring effective monitoring and evidence, not a specific software stack.`

### Trap C: Phytochemical Story Overclaims After Severe Thermal Processing

Bad pattern:

`Retorted garlic curry retains substantial allicin benefit.`

Why it is wrong:

1. Severe thermal processing can destroy or transform the claimed compound.
2. The review must separate source-compound identity from post-process residue or downstream degradation products.
3. In this repo, some garlic paths are intentionally framed around compounds other than allicin.

Preferred review language:

`Remove the retained-allicin claim unless validated post-process evidence exists. If garlic functionality is still important, restate the chemistry using the actual process path and evidence-backed compounds.`

## 4. Verdict Discipline

Use these verdicts consistently:

1. `Requires Revision`
   - evidence gaps remain
   - safety-path logic is incomplete
   - claims are overreaching
2. `Ready With Evidence Pending`
   - corrective direction is technically plausible
   - validation or governance closure is still missing
3. `Safe For Production`
   - claimed controls are implemented
   - evidence closes the safety path
   - no unresolved critical evidence gap remains

## 5. Suggested Report Shape

When rewriting a weak review report, use this structure:

1. `Scope`
   - product family, process type, and claimed safety path
2. `Findings`
   - ordered `CRITICAL` to `MINOR`
   - each item must state the exact mismatch
3. `Scientific Justification`
   - cite canon, validation principle, or regulatory logic
4. `Open Questions`
   - list missing data needed to close the review
5. `Summary`
   - one verdict only
   - do not use `Safe For Production` while required validation evidence is still open