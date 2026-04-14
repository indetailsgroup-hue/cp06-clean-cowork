---
note_type: atomic_note
note_id: AN-CCP4-RETORT-2026-04
title: CCP4 - Thermal Retort Sterilization
family_code: PF-CK-COCONUT
package_candidate: 2026.04-R2
truth_layer: draft
review_status: review_ready
risk_level: red_zone
claim_type: ccp
draft_doc_buckets:
  - pk02
source_refs:
  - SSOT-COCONUT-2026-04
  - C.botulinum-D121C-0.25min-z10C
  - FDA-TH-349
related_repo_docs:
  - docs/OBSIDIAN_FRONTMATTER_SCHEMA_TH.md
tags:
  - ccp
  - retort
  - f0
  - thermal
owner: food_science
last_verified_at: 2026-04-12
---

Lethality requirement for low-acid coconut curry sauces:

- Set retort to 121C; hold >=43 minutes to achieve F0 >=10.0 minutes (covers mesophilic spores in meat-inclusive curries).  
- Cold-spot probe required; system pauses F0 integration whenever T <100C (power drop).  
- If interruption is prolonged, batch is rejected (no re-run) to preserve safety margin.  
- Seal integrity test after cycle; hermetic seal is pass/fail gate.  

Corrective action: failed temperature or seal test -> quarantine lot, initiate deviation report, do not release.
