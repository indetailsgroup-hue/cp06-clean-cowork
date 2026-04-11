# Scientific Review Checklist & Severity Rubric

## Drift Detection Methodology | วิธีการตรวจจับการเบี่ยงเบน

### Three Types of Drift to Catch

**Absolute Drift**
Numeric value falls outside canonical ±tolerance. Example:
- Canon: "CP-06 grinding ≤20°C"
- Found: "CP-06 grinding ≤25°C"
- Drift: 5°C overage → accelerates chlorophyllase degradation → color loss

**Ambiguous Drift**
Wording is safe but operationally vague. Example:
- Canon: "Sous-vide chicken 74°C/2h"
- Found: "Cook chicken until tender and juicy"
- Drift: No measurable endpoint → food-safety risk if someone guesses 65°C

**Semantic Drift**
Terms mixed up or compound claims contradict canon. Example:
- Canon: CP-01 is curry paste (ground chili + spice); CB-01 is condiment base (CP-01 + coconut cream)
- Found: "CP-01 is a creamy coconut curry"
- Drift: CP-01 should not be creamy; describes CB, not CP

---

## Severity Classification | ระดับความรุนแรง

### 🔴 CRITICAL
**Definition:** Immediate food-safety risk, regulatory violation, or production loss of shelf-life/quality.

**Examples:**
1. "Chicken sous-vide at 65°C/2h" (Salmonella risk; canon is 74°C)
2. "CP-06 grind at 40°C" (Chlorophyll destroyed by Chlorophyllase; color+antioxidant loss; canon ≤20°C)
3. "pH not measured; assume neutral" (Could allow pathogen growth if CP actually 4.2; canon requires 4.0–6.0 per paste)
4. "Reheat curry oil to 220°C" (Capsaicin begins degrading >200°C; flavor/potency loss)

**Action:** Stop production, correct immediately. Flag for SOP governance review.

---

### 🟠 MAJOR
**Definition:** Operational ambiguity or measurable drift that degrades product quality or complicates compliance, but not immediate safety risk.

**Examples:**
1. "CP-01 pH is 'acidic'" (Vague; canon is 4.0–4.4 with ±0.2 tolerance. Operator cannot measure or verify.)
2. "Brix should feel sweet enough" (Sensory, unmeasurable; canon CP-02 is 20–24% Brix, objective and testable.)
3. "Cool the paste after grinding" (No time/temp endpoint; canon: rapid chill to ≤4°C within 30 min to inhibit enzyme activity.)
4. CP/CB terminology swapped: "CP-03 contains coconut cream" (CP-03 is paste base; coconut cream is added later to make CB-03.)

**Action:** Correct before next production batch. Include in training.

---

### 🟡 MINOR
**Definition:** Terminology inconsistency, redundant wording, or non-critical specification variation (e.g., rounding).

**Examples:**
1. "CP-01 is a sour curry paste" vs. "CP-01 is the sour curry paste base" (Both acceptable; second is slightly more precise.)
2. "Brix target is 23%" (Canon range 22–26%; 23% is within spec and reasonable mid-point.)
3. "พริกขี้หนู yields 75,000 SHU" (Canon 50,000–100,000; 75,000 is mid-range and plausible, but missing the range nuance.)

**Action:** Document, consider for next edition of SOP. Does not block production or compliance.

---

## Canonical Source Hierarchy | ลำดับชั้นของแหล่งข้อมูล

When specifications conflict:

1. **MASTER_AI_PROMPT_PACKAGE_V1.json** — Wins. Authoritative CP specs, HACCP temps, shelf-life models.
2. **AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md** — Secondary; operational wording baseline.
3. **Production SOP manuals** — Tertiary; derivative from blueprint.
4. **Operator reports or ad-hoc notes** — Inform observations but do not override canon.

If source 1 is silent on a detail, escalate to source 2. If both are silent, conservatively assume the safest spec.

---

## Worked Examples | ตัวอย่างการทำงาน

### Example 1: Chicken Temperature Ambiguity (CRITICAL)

**Context:** Reviewing a new AI SOP for sous-vide chicken production.

**Candidate Text:**
> "Season the chicken breast and vacuum-seal. Place in water bath at medium heat until cooked through, approximately 45 minutes."

**Drift Detection:**
- Canon spec: 74°C / 2 hours (HACCP CCP for poultry)
- Found spec: "medium heat" (ambiguous), "approximately 45 minutes" (wrong time, wrong temp)
- Type: Absolute + Ambiguous drift

**Severity:** CRITICAL
- Food-safety risk: "Medium heat" on a typical stovetop is ~60–70°C; below 74°C threshold.
- Salmonella survival probability non-zero at <74°C; regulatory violation.

**Remediation:**
```
OLD: "Place in water bath at medium heat until cooked through, approximately 45 minutes."
NEW: "Place in vacuum-sealed chicken breast in water bath set to 74°C. 
     Cook for minimum 2 hours. Verify internal temp with calibrated probe."
```

---

### Example 2: CP-06 Grinding Temperature Drift (CRITICAL)

**Context:** Reviewing a recipe guide for green curry paste CP-06 production.

**Candidate Text:**
> "Grind all ingredients (green chilis, garlic, shallots, spices) in food processor until smooth. 
> Let the mixture cool to room temperature before packaging."

**Drift Detection:**
- Canon spec: CP-06 grinding ≤20°C (preserve chlorophyll; inhibit chlorophyllase enzyme)
- Found spec: "room temperature" (~22–25°C after grinding)
- Type: Absolute drift (~3–5°C overage)

**Severity:** CRITICAL
- Chlorophyllase enzyme active 20–40°C; overage at 22–25°C = degradation in-progress
- Color loss (visual quality), antioxidant potency reduction (health claim exposure)
- Shelf-life shortening; regulatory risk if "antioxidant-rich" is claimed

**Remediation:**
```
OLD: "Let the mixture cool to room temperature before packaging."
NEW: "Chill grinding bowl before adding ingredients. Immediately transfer paste to 
     ≤4°C refrigeration. Hold at ≤20°C during grinding. Verify with digital thermometer.
     Package within 30 minutes of grinding to inhibit chlorophyllase enzyme."
```

---

### Example 3: Ambiguous Sweetness Claim (MAJOR)

**Context:** Reviewing marketing copy for CP-02 description.

**Candidate Text:**
> "CP-02 (Hot Curry Paste) — A potent blend of red chilis and spices with a touch of sweetness."

**Drift Detection:**
- Canon spec: CP-02 Brix 20–24% (measurable sugar content); GI depends on sweetener (น้ำตาลมะพร้าว GI 35 or น้ำตาลโตนด GI 40)
- Found spec: "touch of sweetness" (sensory, unmeasurable; no GI or Brix data)
- Type: Ambiguous drift + omitted spec

**Severity:** MAJOR
- Operator cannot verify "touch"; quality control fails without Brix measurement
- Health claim risk: If GI is claimed or implied, missing GI data = regulatory exposure
- Sensory description is marketing language, not production spec

**Remediation:**
```
OLD: "...with a touch of sweetness."
NEW: "...with 20–24% Brix from น้ำตาลมะพร้าว (coconut palm sugar, GI 35). 
     Target Brix at mid-range (22%) for balance with spice heat."
```

---

## Quick Reference: Do's and Don'ts

### ✅ DO
- State numeric limits with units and tolerance (e.g., "74°C ± 1°C")
- Use CP/CB terminology correctly (paste vs. condiment base)
- Ground claims in measurable specs (Brix %, pH ± 0.2, SHU range, °C temp)
- Tie phytochemistry claims to processing (e.g., "antioxidant retained by ≤20°C grinding")
- Reference canonical source when in doubt

### ❌ DON'T
- Use vague sensory language in operational specs ("cooked through," "sweet enough," "tender")
- Omit units (80 what? SHU? Brix? SHU score?)
- Swap CP and CB terminology
- State single values for ranges (say "20–24%" not "22%")
- Make health or shelf-life claims without pH, Brix, a_w, or TACT baseline

---

## How to Use This File in Reviews

1. **Identify the candidate claim** (numeric value, term, or wording).
2. **Check against canonical specs** (MASTER_AI_PROMPT, this guide, worked examples).
3. **Classify drift type** (absolute, ambiguous, semantic).
4. **Assign severity** (CRITICAL, MAJOR, MINOR) using rubric above.
5. **Document and escalate** (critical → governance, major → next SOP revision, minor → log).
6. **Propose remediation** (use worked examples as template).

---

**Last Updated:** 2026-04-11  
**Curated by:** Food Science Review Skill | Thai Curry Cloud Kitchen
