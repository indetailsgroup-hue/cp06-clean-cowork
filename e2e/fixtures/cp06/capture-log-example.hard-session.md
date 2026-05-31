---
protocol_version: 1.1
pilot_type: dry_run
decision_grade: false
fixture_example: true
session_date: 2026-04-26
panel_lead: P-LEAD-HQ-FOODSCI-01
water_hardness: hard
---

# CP-06 Triangle Pilot — Manual Capture Log

> **EXAMPLE ONLY — fictional hard-session fixture for demo / E2E setup.**
> **Optional secondary pass only; do not treat as parity evidence.**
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
| A2 | `n_correct` | 2 | 1 | 2 |
| A3 | `n_total` | 6 | 6 | 6 |
| A4 | `p_value` | 0.648834 | 0.912209 | 0.648834 |
| A5 | `serve_temp_c` mean | 60.2 | 59.6 | 60.1 |
| A6 | `session_date` | 2026-04-26 | 2026-04-26 | 2026-04-26 |
| A7 | `water_hardness` | hard | hard | hard |

### Serve-temp sub-log (A5 detail — probe reading per cup delivery)

| Cup ID | Arm | Timestamp (ISO-8601) | Temp °C | In-band (60 ± 2)? | Notes |
|---|---|---|---|---|---|
| H1-C1 | ctrl_vs_0.15 | 2026-04-26T14:06:10+07:00 | 60.3 | Y | |
| H1-C2 | ctrl_vs_0.15 | 2026-04-26T14:06:58+07:00 | 59.5 | Y | |
| H1-C3 | ctrl_vs_0.15 | 2026-04-26T14:07:43+07:00 | 60.9 | Y | |
| H2-C1 | ctrl_vs_0.30 | 2026-04-26T14:18:22+07:00 | 61.1 | Y | |
| H2-C2 | ctrl_vs_0.30 | 2026-04-26T14:19:01+07:00 | 60.2 | Y | |
| H2-C3 | ctrl_vs_0.30 | 2026-04-26T14:19:56+07:00 | 57.6 | N | hard-water kettle refill delayed handoff to panelist P-005 |
| H3-C1 | ctrl_vs_0.30_saltoffset | 2026-04-26T14:31:05+07:00 | 60.4 | Y | |
| H3-C2 | ctrl_vs_0.30_saltoffset | 2026-04-26T14:31:53+07:00 | 59.7 | Y | |
| H3-C3 | ctrl_vs_0.30_saltoffset | 2026-04-26T14:32:38+07:00 | 60.1 | Y | |

---

## Section B — Manual-only supplementary capture (7 fields, session-level)

| # | Field | Value | Notes / reference |
|---|---|---|---|
| B1 | `qda_deltas` | see sub-table below | Raw deltas only |
| B2 | `panelist_ids` | P-001, P-002, P-003, P-004, P-005, P-006 | Same pseudo-ID roster reused |
| B3 | `wls_seed` | 20260427 | New seed for secondary pass |
| B4 | `aging_day_index` | 0 | Day 0 baseline only |
| B5 | `code_set_3digit` | [714, 285, 439, 560, 918, 372] | Cup coding set |
| B6 | `position_balance_matrix` | see sub-table below | Realized balance only |
| B7 | `fatigue_break_log` | see sub-table below | Cleanse + fatigue events |

### B1 sub-table — `qda_deltas` per arm

| Attribute | `ctrl_vs_0.15` | `ctrl_vs_0.30` | `ctrl_vs_0.30_saltoffset` |
|---|---|---|---|
| bitterness | 0.20 | 0.45 | 0.20 |
| metallic | 0.15 | 0.30 | 0.15 |
| salinity | 0.15 | 0.50 | 0.10 |
| heat | 0.00 | -0.10 | 0.00 |
| sweet_creamy | -0.05 | -0.10 | 0.05 |
| color_vividness | 0.35 | 0.40 | 0.60 |

### B6 sub-table — realized position balance matrix

| Panelist | Arm 1 odd-cup position | Arm 2 odd-cup position | Arm 3 odd-cup position |
|---|---|---|---|
| P-001 | 2 | 3 | 1 |
| P-002 | 3 | 1 | 2 |
| P-003 | 1 | 2 | 3 |
| P-004 | 2 | 1 | 3 |
| P-005 | 1 | 3 | 2 |
| P-006 | 3 | 2 | 1 |

### B7 sub-table — fatigue & palate-cleanse log

| Timestamp | Panelist | Event type (cleanse / fatigue / dropout / other) | Notes |
|---|---|---|---|
| 2026-04-26T14:12:00+07:00 | P-002 | cleanse | rest-gap reset complete before Arm 2 |
| 2026-04-26T14:21:10+07:00 | P-005 | fatigue | requested extra rinse after perceiving higher mineral mouthfeel |

---

## Section C — Free-form protocol observations (PRIMARY deliverable)

### C.1 — Confusing instructions
- Serving staff almost pulled from the wrong jug until the pilot lead restated that this was the hard-water session; jug labeling needs stronger visual differentiation.

### C.2 — Ambiguous thresholds
- Pilot lead asked whether an optional hard-water pass can trigger parity or escalation during dry-run; runbook needs one explicit sentence saying no parity gate applies in pilot mode.

### C.3 — Missing fields
- Scribe wanted a dedicated field for water-source lot or jug label to support post-session logistics traceability.

### C.4 — Equipment issues
- One Arm 2 cup fell out of band because the hard-water kettle refill cycle was slower than expected.

### C.5 — Timing issues
- The post-lunch re-brief took about 4 extra minutes because panelists needed a reminder that the odd-cup task remained unchanged in the second session.

### C.6 — Panelist feedback
- Two panelists said the rinse cadence felt more important in the hard-water session because residual mineral note lingered slightly longer.

### C.7 — Round-1 Medium/Low gaps observed in practice
- Gap 4 — No dedicated artifact field exists for water-source verification evidence even though the hard-water logistics pass makes it operationally useful.

---

## Footer

EXAMPLE ONLY — not evidence for release decision. See [[CP-06-Triangle-Test-Protocol-v1.1]] §11.x and §12.