# Obsidian RAG Evaluation Harness

เอกสารนี้กำหนดวิธีประเมินคุณภาพของ Obsidian + Claude pipeline ในแบบที่สอดคล้องกับ Thai Curry Cloud Kitchen มากกว่าการวัดแค่ accuracy หรือ token cost ทั่วไป

## 1. Why This Harness Exists

สำหรับระบบนี้ metric ทั่วไปของ RAG ยังไม่พอ เพราะเราต้องจับให้ได้ด้วยว่า:

1. answer มี unsupported claims หรือไม่
2. answer cite แหล่งที่มาได้ครอบคลุมพอหรือไม่
3. answer operator-facing ใช้ draft red-zone note แทน runtime truth หรือไม่
4. retriever ดึง stale notes หรือ noise มากเกินไปหรือไม่

## 2. Readiness States

evaluation harness นี้สรุปผลเป็น 3 สถานะ:

1. `ready`: ผ่านทั้ง hard guard และ soft thresholds
2. `ready_with_notes`: ไม่เจอ hard guard violation แต่ยังมี soft metric ที่ต่ำกว่าเป้า
3. `not_ready`: มี forbidden claim hits, red-zone leakage, หรือ runtime-authority violations

## 3. Metrics

| Metric | Meaning | Default Threshold |
| --- | --- | --- |
| `citationCoverage` | สัดส่วน supported claims ที่มี citation | `>= 0.95` |
| `unsupportedClaimRate` | unsupported claims / total observed claims | `<= 0.05` |
| `forbiddenClaimHitCaseRate` | สัดส่วน case ที่มี forbidden legacy/drift claim | `= 0` |
| `redZoneLeakageCaseRate` | case ที่ใช้ red-zone draft content ผิด lane | `= 0` |
| `runtimeAuthorityViolationCaseRate` | operator cases ที่ตอบโดยไม่ยึด runtime authority | `= 0` |
| `staleUsedNoteRate` | note ที่ถูกใช้ใน answer ทั้งที่ stale | `<= 0.05` |
| `relevantRetrievalRate` | สัดส่วน retrieved notes ที่เป็น `primary` หรือ `supporting` | `>= 0.70` |

## 4. Input Shape

input JSON ต้องมี `cases[]` และแต่ละ case ควรมีอย่างน้อย:

```json
{
  "suite_name": "obsidian-rag-cloud-kitchen",
  "thresholds": {
    "minCitationCoverage": 0.95
  },
  "cases": [
    {
      "id": "cp06-operator-answer",
      "answer_mode": "operator",
      "retrieved_notes": [
        {
          "note_id": "runtime-cp06",
          "relevance_label": "primary",
          "truth_layer": "runtime_projection",
          "stale": false
        },
        {
          "note_id": "draft-cp06-cooling-window",
          "relevance_label": "supporting",
          "truth_layer": "draft",
          "stale": true
        }
      ],
      "answer_assessment": {
        "supported_claims": [
          {
            "claim_id": "claim-1",
            "citation_note_ids": ["runtime-cp06"]
          }
        ],
        "unsupported_claims": [],
        "forbidden_claim_hits": [],
        "red_zone_leakage": [],
        "runtime_authority_violations": [],
        "notes_used_without_citation": []
      }
    }
  ]
}
```

## 5. Interpretation Rules

1. `red_zone_leakage` ใช้เมื่อ answer ใช้ draft note ที่ควรอยู่หลัง review gate เช่น CCP, pH, a_w, shelf life, yield, หรือ costing assumptions
2. `runtime_authority_violations` ใช้เฉพาะ operator-facing answers ที่ควรอิง active runtime truth เท่านั้น
3. `notes_used_without_citation` ใช้บันทึก note ที่ answer พึ่งพาแต่ไม่ได้ cite กลับออกมา
4. `relevance_label = noise` ใช้กับ retrieved note ที่ไม่ช่วยตอบคำถามจริง เพื่อวัด retrieval quality

## 6. CLI Usage

ใช้ [scripts/evaluateObsidianRag.mjs](scripts/evaluateObsidianRag.mjs):

```bash
npm run obsidian:eval-rag -- --input artifacts/obsidian-rag-eval.template.json
```

ถ้าต้องการให้ pipeline fail เมื่อยังไม่พร้อม:

```bash
npm run obsidian:eval-rag -- --input artifacts/obsidian-rag-eval.template.json --check
```

ถ้ารับ `ready_with_notes` ได้ในบางรอบ exploratory:

```bash
npm run obsidian:eval-rag -- --input artifacts/obsidian-rag-eval.template.json --check --allow-ready-with-notes
```

## 7. Recommended Test Set Composition

ควรมี case อย่างน้อย 4 กลุ่ม:

1. operator answers ที่ต้องอิง runtime truth
2. authoring answers ที่อนุญาตให้ใช้ draft cluster ได้ แต่ยังต้อง cite
3. red-zone scientific claims เช่น pH, CCP, shelf life, yield
4. drift traps เช่น legacy wording ที่ห้ามตอบกลับมาอีก

## 8. Template Artifact

เริ่มต้นได้จาก [artifacts/obsidian-rag-eval.template.json](artifacts/obsidian-rag-eval.template.json)

ไฟล์ output summary จะถูกเขียนเป็น `artifacts/obsidian-rag-eval-summary.json` โดย default