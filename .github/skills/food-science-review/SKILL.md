---
name: food-science-review
description: "Review HACCP, internal temps, CCP/OPRP limits, pH, Brix, shelf-life wording, phytochemistry claims, CP semantics, and scientific drift across Thai Curry Cloud Kitchen SOPs and content. Catch food-safety errors before production."
argument-hint: "Paste the SOP text, manual section, or scientific claim to review"
user-invocable: true
keywords:
  - HACCP CCP
  - sous-vide chicken beef temperature
  - pH Brix limits curry paste
  - food science drift
  - capsaicin degradation
  - chlorophyll chlorophyllase
  - SOP review
  - Thai curry production
  - พริกแกง
  - food safety compliance
---

# Food Science Review | ทดสอบวิทยาศาสตร์อาหาร

## When to Use | เมื่อใดที่ใช้

Use this skill when reviewing:
- HACCP Critical Control Points (CCP) or Operational Pre-Requisite Programs (OPRP)
- Sous-vide internal temperatures (chicken breast, beef, proteins)
- Curry paste (CP) pH, Brix, grinding temperature specs
- Shelf-life, sensory, or phytochemistry claims in manuals or AI SOP
- Scientific fact or limit drift in production documentation
- Chili SHU, sweetener GI, or enzyme degradation claims

## Core Procedure | ขั้นตอนหลัก

**Step 1: Extract Candidate Limits**
Identify any numeric claim (temp, pH, Brix, SHU, time, GI, etc.) in the text being reviewed.

**Step 2: Cross-Check Against Canonical Set**
Compare against Thai Curry Cloud Kitchen canonical limits (see reference file and worked examples).

**Step 3: Detect Drift**
- Absolute drift: value is outside spec (e.g., CP-06 grinding temp >20°C, or pH outside ±0.2)
- Ambiguous drift: wording is safe but imprecise (e.g., "cook until safe" vs. "74°C/2h for chicken")
- Semantic drift: CP vs. CB terminology swapped, or compound claims contradict canon

**Step 4: Classify Severity**
Use the three-tier system (Critical/Major/Minor). See reference file for rubric.

**Step 5: Document Findings**
Record discovery, source, severity, and remediation. Do not edit unless explicitly requested.

## Key Specs at a Glance | ข้อมูลสำคัญ

### Curry Pastes (CP-01 to CP-06)
| Code | Name (Thai) | pH Range | Brix Range | Special Notes |
|------|-------------|----------|-----------|---------------|
| CP-01 | พริกแกงส้ม | 4.0–4.4 | 22–26% | High acid (tamarind base) |
| CP-02 | พริกแกงเผ็ด | 4.0–4.4 | 20–24% | Hottest SHU profile |
| CP-03 | พริกแกงมัสมั่น | 5.0–5.5 | 24–28% | Peanut-based richness |
| CP-04 | พริกพะแนง | 5.0–5.5 | 22–26% | Silky fat suspension |
| CP-05 | พริกแกงกะหรี่ | 5.0–5.5 | 20–24% | Turmeric-forward, earthy |
| CP-06 | พริกแกงเขียวหวาน | 5.5–6.0 | 18–24% | Grinding ≤20°C (chlorophyll) |

### HACCP CCP: Protein Sous-Vide
- **Chicken breast:** 74°C / 2 hours minimum
- **Beef (general):** 63°C / 24 hours (low-temperature precision needed)

### Chili SHU Reference
- พริกขี้หนู (Thai bird chili): 50,000–100,000 SHU
- พริกจินดา (Jindara/Jinda red): 15,000–30,000 SHU

### Sweetener Profiles
| Sweetener (Thai) | GI | Brix (saturated) | Use Case |
|------------------|----|----|------------|
| น้ำตาลมะพร้าว | 35 | 75–80% | CP-02, CP-01 (acidic base) |
| น้ำตาลโตนด | 40 | 70–75% | CP-03, CP-04 (nutty pastes) |

### Phytochemistry Critical Points
- **Capsaicin degradation:** Significant loss above 200°C; avoid re-heating cooked chili oil above 180°C
- **Chlorophyll degradation:** Chlorophyllase enzyme active 20–40°C; CP-06 requires ≤20°C grinding to preserve green color and antioxidant potency

## Review Checklist Snapshot | รายการตรวจสอบ

✓ Internal temp exact match (chicken 74°C, beef 63°C stated, not "cooked through")  
✓ Cooling wording: "Rapid chill to ≤4°C within X min" (operational clarity)  
✓ pH range stated as single unit or ±tolerance (not "slightly acidic")  
✓ Brix as percentage, sweetness claim tied to GI if made  
✓ CP code used, not conflated with CB (condiment base) or raw chili paste  
✓ Grinding/heat claim matches CP-06 chlorophyll protection if green curry  
✓ Shelf-life claim grounded in pH, Brix, a_w, or TACT  
✓ SHU or capsaicin claim sourced (bird chili vs. Jindara)  
✓ Phytochemistry claim tied to processing (e.g., "antioxidant retained by ≤20°C grind")

## Sources of Truth (Priority) | แหล่งความจริง

1. `docs/MASTER_AI_PROMPT_PACKAGE_V1.json` (canonical spec)
2. `docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md` (SOP baseline)
3. Reviewed production manuals and operator SOPs
4. When in doubt: conservative (safer) interpretation wins
5. For retort, acidified, shelf-stable, or reduced-oxygen reviews: do not universalize `pH`, `a_w`, or `F0` thresholds across every family; require validated product-specific specs when the canon treats them as conditional safety-path controls

## Output Template

When a review is requested, provide:

```
REVIEW FINDING
==============
Candidate Text: [excerpt]
Severity: [Critical/Major/Minor]
Issue: [drift type and description]
Canon Spec: [correct value or wording]
Remediation: [suggest edit or confirmation needed]
```

## Resources

- [Scientific Review Checklist & Severity Rubric](./references/scientific-review-checklist.md)
- [Retort And Acidified Review Boundaries](./references/retort-acidified-review-boundaries.md)
- [Retort Safety Validation Report V2](./references/retort-safety-validation-report-v2.md)
- Worked examples of Common Findings (see reference file)
