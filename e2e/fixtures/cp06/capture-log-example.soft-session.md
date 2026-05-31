---
protocol_version: 1.1
pilot_type: dry_run
decision_grade: false
fixture_example: true
session_date: 2026-04-26
panel_lead: P-LEAD-HQ-FOODSCI-01
water_hardness: soft
---

# CP-06 Triangle Pilot — Manual Capture Log

> **EXAMPLE ONLY — fictional soft-session fixture for demo / E2E setup.**
> **See also: [[CP-06-Triangle-Test-Protocol-v1.1]]**

## §11.x Dry-Run Pilot Output Disclaimer — VERBATIM

**ภาษาไทย:**
⚠️ DRY-RUN PILOT — non-decision-grade. ไม่ใช่หลักฐาน go/no-go สำหรับ CP-06 citrate overlay. ใช้เพื่อ debug protocol/workflow เท่านั้น. Decision-grade ต้องใช้ Triangle Protocol v1.2+ กับ n≥30 trained หรือ n≥36 naive.

**English:**
⚠️ DRY-RUN PILOT — non-decision-grade. NOT evidence for CP-06 citrate overlay go/no-go. For protocol/workflow debug only. Decision-grade results require Triangle Protocol v1.2+ with n≥30 trained or n≥36 naive.

---

## Section A — Hard-required capture (7 fields, one row per arm)

| # | Field | `ctrl_vs_0.15` | `ctrl_vs_0.30` | `ctrl_vs_0.30_saltoffset` |
|---|---|---|---|---|
| A1 | `arm_name` | ctrl_vs_0.15 | ctrl_vs_0.30 | ctrl_vs_0.30_saltoffset |
| A2 | `n_correct` | 3 | 2 | 3 |
| A3 | `n_total` | 6 | 6 | 6 |
| A4 | `p_value` | 0.319616 | 0.648834 | 0.319616 |
| A5 | `serve_temp_c` mean | 59.7 | 59.6 | 60.0 |
| A6 | `session_date` | 2026-04-26 | 2026-04-26 | 2026-04-26 |
| A7 | `water_hardness` | soft | soft | soft |

### Serve-temp sub-log (A5 detail — probe reading per cup delivery)

| Cup ID | Arm | Timestamp (ISO-8601) | Temp °C | In-band (60 ± 2)? | Notes |
|---|---|---|---|---|---|
| A1-C1 | ctrl_vs_0.15 | 2026-04-26T09:05:10+07:00 | 60.4 | Y | |
| A1-C2 | ctrl_vs_0.15 | 2026-04-26T09:06:05+07:00 | 59.8 | Y | |
| A1-C3 | ctrl_vs_0.15 | 2026-04-26T09:06:55+07:00 | 58.9 | Y | |
| A2-C1 | ctrl_vs_0.30 | 2026-04-26T09:16:20+07:00 | 60.1 | Y | |
| A2-C2 | ctrl_vs_0.30 | 2026-04-26T09:17:08+07:00 | 61.0 | Y | |
| A2-C3 | ctrl_vs_0.30 | 2026-04-26T09:17:59+07:00 | 57.8 | N | delivered late to panelist P-004 |
| A3-C1 | ctrl_vs_0.30_saltoffset | 2026-04-26T09:28:15+07:00 | 60.7 | Y | |
| A3-C2 | ctrl_vs_0.30_saltoffset | 2026-04-26T09:29:03+07:00 | 60.0 | Y | |
| A3-C3 | ctrl_vs_0.30_saltoffset | 2026-04-26T09:29:52+07:00 | 59.4 | Y | |

---

## Section B — Manual-only supplementary capture (7 fields, session-level)

| # | Field | Value | Notes / reference |
|---|---|---|---|
| B1 | `qda_deltas` | see sub-table below | Raw deltas only |
| B2 | `panelist_ids` | P-001, P-002, P-003, P-004, P-005, P-006 | OFFLINE mapping only |
| B3 | `wls_seed` | 20260426 | Reproducible sequence seed |
| B4 | `aging_day_index` | 0 | Day 0 baseline only |
| B5 | `code_set_3digit` | [237, 481, 652, 193, 847, 506] | Cup coding set |
| B6 | `position_balance_matrix` | see sub-table below | Realized balance only |
| B7 | `fatigue_break_log` | see sub-table below | Cleanse + fatigue events |

### B1 sub-table — `qda_deltas` per arm

| Attribute | `ctrl_vs_0.15` | `ctrl_vs_0.30` | `ctrl_vs_0.30_saltoffset` |
|---|---|---|---|
| bitterness | 0.15 | 0.35 | 0.10 |
| metallic | 0.05 | 0.20 | 0.10 |
| salinity | 0.10 | 0.45 | 0.05 |
| heat | -0.10 | -0.15 | -0.05 |
| sweet_creamy | 0.05 | -0.05 | 0.10 |
| color_vividness | 0.40 | 0.55 | 0.70 |

### B6 sub-table — realized position balance matrix

| Panelist | Arm 1 odd-cup position | Arm 2 odd-cup position | Arm 3 odd-cup position |
|---|---|---|---|
| P-001 | 1 | 2 | 3 |
| P-002 | 2 | 3 | 1 |
| P-003 | 3 | 1 | 2 |
| P-004 | 1 | 3 | 2 |
| P-005 | 2 | 1 | 3 |
| P-006 | 3 | 2 | 1 |

### B7 sub-table — fatigue & palate-cleanse log

| Timestamp | Panelist | Event type (cleanse / fatigue / dropout / other) | Notes |
|---|---|---|---|
| 2026-04-26T09:12:00+07:00 | P-003 | cleanse | standard 2-min cleanse |
| 2026-04-26T09:18:10+07:00 | P-004 | fatigue | asked for extra water before Arm 3 |

---

## Section C — Free-form protocol observations (PRIMARY deliverable)

### C.1 — Confusing instructions
- Panelists asked whether they should choose the most different cup or simply the odd cup; briefing script needs one clearer Thai sentence.

### C.2 — Ambiguous thresholds
- Hedonic Δ ≤ 0.5 wording was not needed in dry-run but confused the pilot lead when reading the template footer.

### C.3 — Missing fields
- Scribe wanted a dedicated field for actual first-sip timestamp separate from cup delivery timestamp.

### C.4 — Equipment issues
- One cup in Arm 2 dropped below band because warming tray spacing caused a late handoff.

### C.5 — Timing issues
- The transition from Arm 2 to Arm 3 took longer than planned because palate-cleanse reset was not called loudly enough.

### C.6 — Panelist feedback
- Two panelists reported the 3-digit codes were readable, but wanted bigger font on the cup labels.

### C.7 — Round-1 Medium/Low gaps observed in practice
- Gap 8 — Pseudo-ID logging worked, but the offline mapping reminder should be surfaced earlier in the runbook.

---

## Footer

EXAMPLE ONLY — not evidence for release decision. See [[CP-06-Triangle-Test-Protocol-v1.1]] §11.x and §12.