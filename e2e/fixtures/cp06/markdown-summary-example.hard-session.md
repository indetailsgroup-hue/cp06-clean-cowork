---
type: pilot-summary
pilot_type: dry_run
decision_grade: false
protocol_version: 1.1
fixture_example: true
---

# ⚠️ DRY-RUN PILOT — non-decision-grade

**ภาษาไทย:**
⚠️ DRY-RUN PILOT — non-decision-grade. ไม่ใช่หลักฐาน go/no-go สำหรับ CP-06 citrate overlay. ใช้เพื่อ debug protocol/workflow เท่านั้น. Decision-grade ต้องใช้ Triangle Protocol v1.2+ กับ n≥30 trained หรือ n≥36 naive.

**English:**
⚠️ DRY-RUN PILOT — non-decision-grade. NOT evidence for CP-06 citrate overlay go/no-go. For protocol/workflow debug only. Decision-grade results require Triangle Protocol v1.2+ with n≥30 trained or n≥36 naive.

> **EXAMPLE ONLY — fictional hard-session fixture for demo / E2E setup.**
> **Optional secondary pass only; no parity gate applies in pilot mode.**
> **See also: [[CP-06-Triangle-Test-Protocol-v1.1]]**

## 1. Pilot metadata

| Field | Value |
|---|---|
| Pilot type | `dry_run` |
| Decision-grade? | **false** |
| Protocol version | 1.1 |
| Session date | 2026-04-26 |
| Water hardness | hard |
| Panelists (n) | 6 |
| Pilot lead | `P-LEAD-HQ-FOODSCI-01` |
| Site | internal-staff-tasting-room |
| WLS seed | 20260427 |
| Aging day index | 0 (baseline only) |

## 2. Arm results table (Section A hard-required — observational only)

| Arm | `n_correct` | `n_total` | `p_value` | `serve_temp_c` mean | serve-temp % in-band |
|---|---|---|---|---|---|
| `ctrl_vs_0.15` | 2 | 6 | 0.648834 | 60.2 | 100.0% |
| `ctrl_vs_0.30` | 1 | 6 | 0.912209 | 59.6 | 66.7% |
| `ctrl_vs_0.30_saltoffset` | 2 | 6 | 0.648834 | 60.1 | 100.0% |

> **Reminder:** this is an optional hard-water logistics pass for dry-run only. These numbers MUST NOT be interpreted as a soft/hard parity result, verdict, or release signal.

## 3. Protocol observations (Section C harvest)

> Target ≥ 5 distinct observations across ≥ 3 sub-categories.

### 3.1 Confusing instructions (C.1)
- Serving staff almost pulled from the wrong jug until the pilot lead restated that this was the hard-water session; jug labeling needs stronger visual differentiation.

### 3.2 Ambiguous thresholds (C.2)
- Pilot lead asked whether an optional hard-water pass can trigger parity or escalation during dry-run; runbook needs one explicit sentence saying no parity gate applies in pilot mode.

### 3.3 Missing fields (C.3)
- Scribe wanted a dedicated field for water-source lot or jug label to support post-session logistics traceability.

### 3.4 Equipment issues (C.4)
- One Arm 2 cup fell out of band because the hard-water kettle refill cycle was slower than expected.

### 3.5 Timing issues (C.5)
- The post-lunch re-brief took about 4 extra minutes because panelists needed a reminder that the odd-cup task remained unchanged in the second session.

### 3.6 Panelist feedback (C.6)
- Two panelists said the rinse cadence felt more important in the hard-water session because residual mineral note lingered slightly longer.

### 3.7 Round-1 Medium/Low gaps observed in practice (C.7)
- Gap 4 — No dedicated artifact field exists for water-source verification evidence even though the hard-water logistics pass makes it operationally useful.

## 4. Exit-criteria checklist

- [x] **C1 — Runbook executability** — optional secondary pass executed without hard blockers
- [x] **C2 — Field-capture completeness** — all 7 Section A fields × 3 arms + all 7 Section B fields captured
- [x] **C3 — Serve-temp compliance** — ≥ 80 % of cups in 60 ± 2 °C band at session level overall
- [x] **C4 — Banner integrity** — §11.x banner verbatim on all deliverables
- [x] **C5 — Observation harvest** — ≥ 5 distinct observations across ≥ 3 sub-categories

**Pilot outcome:** ☑ runbook-usability success · ☐ incomplete (re-run required)

## 5. Recommended v1.2 revisions

| Observation (short) | Category | Proposed v1.2 revision |
|---|---|---|
| Jug labeling too weak for hard-water pass | v1.2-blocker | Add distinct soft/hard water visual coding to preflight and bench setup |
| No field for water-source lot or jug label | v1.2-revision | Add optional logistics traceability field to manual capture / future persistence debate |
| Hard-water parity confusion during dry-run | v1.2-revision | Add explicit "no parity gate in pilot" callout to Phase 5 and exit criteria |
| Kettle refill slowed Arm 2 | v1.2-nice-to-have | Add refill timing buffer before optional hard-water Arm 2 |

## 6. Out-of-scope (explicitly NOT included)

This summary does NOT contain:
- Any soft/hard parity conclusion
- Any §8 verdict label (`ship_0_15` / `ship_0_30_offset` / `escalate_option_c` / `reformulate`)
- Hedonic CI pass/fail
- `qda_no_supra` boolean
- Persistence to `sensory_panel_results`

---

## Footer

EXAMPLE ONLY — not evidence for release decision. See [[CP-06-Triangle-Test-Protocol-v1.1]] §11.x and §12.

*Last updated: 2026-04-19*
*Pilot lead: `P-LEAD-HQ-FOODSCI-01` · Post-pilot gate: food-science-reviewer*