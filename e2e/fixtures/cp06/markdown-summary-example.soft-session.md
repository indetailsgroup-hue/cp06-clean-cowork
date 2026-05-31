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

> **EXAMPLE ONLY — fictional soft-session fixture for demo / E2E setup.**
> **See also: [[CP-06-Triangle-Test-Protocol-v1.1]]**

## 1. Pilot metadata

| Field | Value |
|---|---|
| Pilot type | `dry_run` |
| Decision-grade? | **false** |
| Protocol version | 1.1 |
| Session date | 2026-04-26 |
| Water hardness | soft |
| Panelists (n) | 6 |
| Pilot lead | `P-LEAD-HQ-FOODSCI-01` |
| Site | internal-staff-tasting-room |
| WLS seed | 20260426 |
| Aging day index | 0 (baseline — Day 7 is full-panel only per v1.1 §12 item 1) |

## 2. Arm results table (Section A hard-required — observational only)

| Arm | `n_correct` | `n_total` | `p_value` | `serve_temp_c` mean | serve-temp % in-band |
|---|---|---|---|---|---|
| `ctrl_vs_0.15` | 3 | 6 | 0.319616 | 59.7 | 100.0% |
| `ctrl_vs_0.30` | 2 | 6 | 0.648834 | 59.6 | 66.7% |
| `ctrl_vs_0.30_saltoffset` | 3 | 6 | 0.319616 | 60.0 | 100.0% |

> **Reminder:** numbers above are logged for runbook-debug purposes only. At n = 6–8 the binomial test is underpowered; these values MUST NOT be used to infer ship/no-ship. No verdict label is emitted.

## 3. Protocol observations (Section C harvest)

> Target ≥ 5 distinct observations across ≥ 3 sub-categories.

### 3.1 Confusing instructions (C.1)
- Panelists asked whether they should choose the most different cup or simply the odd cup; briefing script needs one clearer Thai sentence.

### 3.2 Ambiguous thresholds (C.2)
- Hedonic Δ ≤ 0.5 wording was not needed in dry-run but confused the pilot lead when reading the template footer.

### 3.3 Missing fields (C.3)
- Scribe wanted a dedicated field for actual first-sip timestamp separate from cup delivery timestamp.

### 3.4 Equipment issues (C.4)
- One cup in Arm 2 dropped below band because warming tray spacing caused a late handoff.

### 3.5 Timing issues (C.5)
- The transition from Arm 2 to Arm 3 took longer than planned because palate-cleanse reset was not called loudly enough.

### 3.6 Panelist feedback (C.6)
- Two panelists reported the 3-digit codes were readable, but wanted bigger font on the cup labels.

### 3.7 Round-1 Medium/Low gaps observed in practice (C.7)
- Gap 8 — Pseudo-ID logging worked, but the offline mapping reminder should be surfaced earlier in the runbook.

## 4. Exit-criteria checklist

- [x] **C1 — Runbook executability** — all phases executed without hard blockers
- [x] **C2 — Field-capture completeness** — all 7 Section A fields × 3 arms + all 7 Section B fields captured
- [x] **C3 — Serve-temp compliance** — ≥ 80 % of cups in 60 ± 2 °C band at session level overall
- [x] **C4 — Banner integrity** — §11.x banner verbatim on all deliverables
- [x] **C5 — Observation harvest** — ≥ 5 distinct observations across ≥ 3 sub-categories

**Pilot outcome:** ☑ runbook-usability success · ☐ incomplete (re-run required)

## 5. Recommended v1.2 revisions

| Observation (short) | Category | Proposed v1.2 revision |
|---|---|---|
| Briefing script confuses “odd cup” vs “most different” | v1.2-blocker | Replace briefing with one direct Thai instruction and a worked warm-up example |
| Missing first-sip timestamp field | v1.2-revision | Add `first_sip_timestamp_iso` to manual-capture / future persistence spec |
| Warming tray spacing caused one out-of-band cup | v1.2-revision | Add tray layout note and handoff SLA to runbook Phase 2 |
| Offline pseudo-ID reminder appears too late | v1.2-nice-to-have | Move offline mapping reminder into preflight checklist |

## 6. Out-of-scope (explicitly NOT included)

This summary does NOT contain:
- Any §8 verdict label (`ship_0_15` / `ship_0_30_offset` / `escalate_option_c` / `reformulate`)
- Hedonic CI pass/fail
- `qda_no_supra` boolean
- Persistence to `sensory_panel_results`

---

## Footer

EXAMPLE ONLY — not evidence for release decision. See [[CP-06-Triangle-Test-Protocol-v1.1]] §11.x and §12.

*Last updated: 2026-04-19*
*Pilot lead: `P-LEAD-HQ-FOODSCI-01` · Post-pilot gate: food-science-reviewer*