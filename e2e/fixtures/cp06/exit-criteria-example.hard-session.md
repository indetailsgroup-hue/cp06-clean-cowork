---
type: exit-criteria
pilot_type: dry_run
decision_grade: false
protocol_version: 1.1
fixture_example: true
---

# CP-06 Triangle Pilot — Exit Criteria

> **EXAMPLE ONLY — fictional hard-session fixture for demo / E2E setup.**
> **Optional secondary pass only; no parity gate applies in pilot mode.**
> **See also: [[CP-06-Triangle-Test-Protocol-v1.1]] §11.3 and §12**

## §11.x Dry-Run Pilot Output Disclaimer — VERBATIM

**ภาษาไทย:**
⚠️ DRY-RUN PILOT — non-decision-grade. ไม่ใช่หลักฐาน go/no-go สำหรับ CP-06 citrate overlay. ใช้เพื่อ debug protocol/workflow เท่านั้น. Decision-grade ต้องใช้ Triangle Protocol v1.2+ กับ n≥30 trained หรือ n≥36 naive.

**English:**
⚠️ DRY-RUN PILOT — non-decision-grade. NOT evidence for CP-06 citrate overlay go/no-go. For protocol/workflow debug only. Decision-grade results require Triangle Protocol v1.2+ with n≥30 trained or n≥36 naive.

---

## Example result

| Criterion | Result | Basis |
|---|---|---|
| C1 — Runbook executability | PASS | Optional hard-water Phase 5 executed without hard blockers |
| C2 — Field-capture completeness | PASS | All 7 Section A fields × 3 arms + all 7 Section B fields captured |
| C3 — Serve-temp compliance | PASS | 8/9 cups in-band = 88.9%; single out-of-band cup has logged reason |
| C4 — Banner integrity | PASS | Banner present verbatim on capture log, JSON, markdown summary, and Slack post |
| C5 — Observation harvest | PASS | 7 observations across 7 sub-categories |

**Pilot outcome:** ☑ runbook-usability success · ☐ incomplete (re-run required)

---

## Counter-criteria lockout check

These were intentionally ignored in this example and did NOT affect pilot success:

1. Soft/hard parity or aggregation conclusion
2. `p_value` crossing 0.05
3. Panelist agreement patterns
4. QDA threshold crossings
5. Hedonic CI pass/fail
6. Any §8 verdict label
7. `n_effective ≥ 24` dropout floor

---

## Post-pilot next steps in this fictional example

1. Attach the optional hard-session deliverables to the same pilot package for reviewer context
2. Promote Section C observations into v1.2 revision candidates focused on water-handling logistics
3. Keep Stream Q deferred until debrief is complete

---

## Footer

EXAMPLE ONLY — not evidence for release decision. See [[CP-06-Triangle-Test-Protocol-v1.1]] §11.x and §12.