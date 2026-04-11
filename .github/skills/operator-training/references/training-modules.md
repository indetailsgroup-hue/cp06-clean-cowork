# Training Modules Reference Library

Complete templates and scaffolding for creating new operator training modules.

---
## Module Template (Blank)

Copy this template for every new training module:

```markdown
# [SOP-XX: Station Name]

**Duration:** Theory [X] min | Practical [X] min | Assessment [X] min
**Station:** [1-6]
**Target Audience:** Operators new to [station name]
**Recertification:** Every 12 months
**Language:** Thai/English mixed

---
## Theory Section (Duration: [X] minutes)

### Why This Matters
[2-3 paragraphs explaining the business/safety/quality impact]

**Key Quote:**
> "Safety and consistency start here. This station is critical because..."

### Learning Objectives
By the end of this module, you will be able to:
1. [Understand/identify/execute X]
2. [Understand/identify/execute Y]
3. [Understand/identify/execute Z]

### Key Concepts

#### Concept 1: [Name in Thai & English]
**Thai:** [ชื่อ]
**English:** [Name]

Definition and why it matters...

**Real Example:**
- Correct: [description + photo/video]
- Incorrect: [common mistake + photo/video]

#### Concept 2: [Name]
[Same structure as Concept 1]

### Equipment & Materials
- [Item 1]: Purpose, how to use
- [Item 2]: Purpose, how to use
- [Item 3]: Purpose, how to use

**Safety Warnings:**
⚠️ [Warning 1]
⚠️ [Warning 2]
⚠️ [Warning 3]

### Vocabulary List
| Thai | English | Definition |
|------|---------|-----------|
| [Thai] | [English] | [Definition] |

---
## Practical Section (Duration: [X] minutes)

### Before You Start
- [ ] Read Theory section completely
- [ ] Gather all equipment listed above
- [ ] Find partner/trainer for checkpoint verification
- [ ] Allocate uninterrupted time

### Step-by-Step Procedure

**Step 1: [Action]**
- [ ] Checkpoint: Trainer verifies
- Common mistake: [What operators get wrong]
- Recovery: [How to fix if it goes wrong]

**Step 2: [Action]**
- [ ] Checkpoint: Trainer verifies
- Common mistake: [What operators get wrong]
- Recovery: [How to fix if it goes wrong]

**Step 3: [Action]**
- [ ] Checkpoint: Trainer verifies
- Common mistake: [What operators get wrong]
- Recovery: [How to fix if it goes wrong]

**Final Checkpoint:**
Trainer signs off: _________________ Date: _______

### Scenario Drills (Pick 2-3)

**Scenario A: [Problem Situation]**
Situation: [Describe what happens]
- What would you do?
- Why that choice?
- What would be wrong?

Expected Response:
- [Correct action 1]
- [Correct action 2]
- [Avoid: common wrong action]

**Scenario B: [Problem Situation]**
[Same structure as Scenario A]

### Solo Practice Log
| Date | Practice Time | Notes | Trainer Sign-Off |
|------|---------------|-------|------------------|
| [YYYY-MM-DD] | [Duration] | [What went well/struggled] | [Signature] |
| | | | |
| | | | |

---
## Assessment Section (Duration: [X] minutes)

### Written Quiz

**Quiz ID:** [SOP-XX-quiz-v1]
**Questions:** [15-20]
**Time Limit:** [20-30] minutes
**Pass Score:** 80%

Sample Questions (see full quiz in separate file):

**Q1 (Knowledge):** [Definition question]
A) [Option]
B) [Option]
C) [Correct option] ✓
D) [Option]

**Q8 (Application):** [Scenario-based question]
A) [Option]
B) [Correct option] ✓
C) [Option]
D) [Option]

**Q15 (Safety):** [Safety procedure question]
A) [Dangerous option]
B) [Dangerous option]
C) [Correct option] ✓
D) [Option]

### Practical Demonstration

**What Trainer Will Observe:**
- [ ] Correct equipment setup
- [ ] All procedure steps executed in order
- [ ] Safety protocols followed throughout
- [ ] Accurate measurements/readings
- [ ] Proper documentation/logging
- [ ] Clean-up completed

**Practical Score Card:**
| Competency | Excellent (90-100) | Good (80-89) | Needs Improvement (<80) |
|------------|-------------------|--------------|-------------------------|
| [Skill 1] | | | |
| [Skill 2] | | | |
| [Skill 3] | | | |
| [Skill 4] | | | |

**Overall Practical Score:** ______ / 100

**Practical Outcome:**
- [ ] PASS (90+ score)
- [ ] CONDITIONAL PASS (80-89, needs 1 recheck)
- [ ] NEEDS RETRAINING (<80, schedule retake)

### Sign-Off

**Written Quiz Results:**
- Date Taken: _____________
- Score: ______ / 100
- Passed: [ ] YES [ ] NO

**Practical Exam Results:**
- Date: _____________
- Score: ______ / 100
- Passed: [ ] YES [ ] NO

**Trainer Name (Print):** _____________________
**Trainer Signature:** _________________________ Date: _______

**Operator Name (Print):** ___________________
**Operator Signature:** ________________________ Date: _______

**Certification Valid Until:** _________________ (12 months from pass date)

---
## Module Registration JSON

Save this to `modules/SOP-XX.json`:

```json
{
  "module_id": "SOP-XX",
  "title": "[Station Name]",
  "station": [1-6],
  "difficulty": "beginner|intermediate|advanced",
  "duration_theory_minutes": [X],
  "duration_practical_minutes": [X],
  "duration_assessment_minutes": [X],
  "quiz_id": "SOP-XX-quiz-v1",
  "quiz_questions_count": [15-20],
  "passing_written_score": 80,
  "passing_practical_score": 90,
  "recertification_months": 12,
  "prerequisite_modules": ["SOP-01"],
  "created_at": "2024-04-11",
  "last_updated_at": "2024-04-11",
  "created_by": "Training Team",
  "version": "1.0"
}
```

---
## Quick Reference: All Modules

| Station | SOP | Module | Duration | Quiz Qs |
|---------|-----|--------|----------|---------|
| 1 | SOP-01 | Ingredient Prep | 40 min | 15 |
| 2 | SOP-02 | Thermal Kinetics | 50 min | 18 |
| 3 | SOP-03 | Lab Testing | 60 min | 15 |
| 4 | SOP-04 | Packaging | 45 min | 16 |
| 5 | SOP-05 | HACCP & Traceability | 50 min | 20 |
| 6 | SOP-06 | Equipment Maintenance | 55 min | 17 |

---
## Quiz Generation Checklist

When creating a new quiz from an SOP:

- [ ] Read entire SOP document 2x
- [ ] Highlight 5 critical concepts
- [ ] Identify 2-3 common mistakes
- [ ] Create 4-5 knowledge questions (definitions)
- [ ] Create 5-7 application questions (scenarios)
- [ ] Create 4-5 safety questions (critical procedures)
- [ ] Add passing answer explanation (why correct, why others wrong)
- [ ] Test quiz on 3 operators (validate clarity)
- [ ] Adjust wording based on test feedback
- [ ] Save as JSON with unique quiz_id
- [ ] Register in modules.json

**Quiz Question Mix:**
```
Total 15-20 questions:
- 4-5 Knowledge (basic definitions)
- 5-7 Application (work scenarios)
- 4-5 Safety (critical/dangerous situations)
- Mix difficulty: 40% easy, 40% medium, 20% hard
- Each question <= 100 words
- All options plausible (no trick answers)
```

**Sample Knowledge Question:**
```
Q: What is the purpose of calibrating the scale before ingredient prep?
A) To make the scale work faster
B) To ensure accurate weight measurements within 0.1g
C) To meet government regulations only
D) All of above

Explanation: B is correct. Calibration ensures every measurement is accurate 
to 0.1g, which is critical for consistent curry paste formulation. This affects 
both taste and food safety.
```

**Sample Application Question:**
```
Q: You're weighing galangal for CP-01. First weigh: 234.2g. Second weigh: 234.5g. 
This is a variance of 0.3g or 0.1%. What should you do?

A) Use 234.2g (first reading is always right)
B) Use 234.5g (latest reading is most accurate)
C) Accept either - variance within 2% tolerance ✓
D) Reject the batch, recalibrate scale

Explanation: C is correct. SOP-01 allows 2% variance between measurements. 
0.1% variance means the scale is well-calibrated and measurement is accurate. 
You can proceed with either reading.
```

**Sample Safety Question:**
```
Q: You notice garlic that arrived yesterday was left on the counter 
(not refrigerated). What do you do immediately?

A) Use it, garlic doesn't spoil quickly
B) Mark as spoiled, do not use, report to supervisor ✓
C) Smell it, if it seems OK, use it
D) Wash it with hot water then use

Explanation: B is correct. SOP-01 requires all ingredients stored at 4-8°C. 
Garlic stored at room temperature risks bacterial growth and food poisoning. 
Never use, always report. This is a critical safety control.
```

---
## Progress Dashboard SQL

Track operator training progress:

```sql
-- Operator certification status by station
SELECT
  o.name_th,
  o.name_en,
  b.branch_name,
  sc.station_number,
  sc.certification_name,
  CASE
    WHEN sc.certified_date IS NOT NULL THEN 'Certified'
    WHEN sc.passed_practical_exam THEN 'Awaiting Sign-Off'
    WHEN sc.passed_written_quiz THEN 'Practical Pending'
    ELSE 'In Progress'
  END as status,
  sc.written_score,
  sc.practical_score,
  sc.certified_date,
  sc.expires_at
FROM operators o
JOIN branches b ON o.branch_id = b.id
LEFT JOIN station_certifications sc ON o.id = sc.operator_id
ORDER BY o.branch_id, o.name_th, sc.station_number;

-- Training completion rate by branch
SELECT
  b.branch_name,
  COUNT(DISTINCT o.id) as total_operators,
  COUNT(DISTINCT CASE WHEN sc.certified_date IS NOT NULL THEN o.id END) as fully_certified,
  ROUND(100.0 * COUNT(DISTINCT CASE WHEN sc.certified_date IS NOT NULL THEN o.id END) 
        / COUNT(DISTINCT o.id), 1) as certification_rate_percent
FROM branches b
JOIN operators o ON b.id = o.branch_id
LEFT JOIN station_certifications sc ON o.id = sc.operator_id
GROUP BY b.id, b.branch_name
ORDER BY certification_rate_percent DESC;
```

---
## Trainer Responsibilities

**Before Module:**
- [ ] Review module content 1x
- [ ] Gather all equipment/materials
- [ ] Prepare practice scenarios
- [ ] Test quiz on 2 sample operators
- [ ] Schedule with operators (24 hr notice)

**During Module:**
- [ ] Walk through theory section (explanation + Q&A)
- [ ] Demonstrate practical procedure (narrate each step)
- [ ] Observe operator practice (guide, correct mistakes)
- [ ] Conduct written quiz (proctored, no notes)
- [ ] Conduct practical exam (scored observation)

**After Module:**
- [ ] Record scores in training database
- [ ] Schedule recertification (12 months out)
- [ ] Provide feedback to operator
- [ ] Report completion to branch manager
- [ ] Update training dashboard

---
## Common Mistakes & How to Coach

### Mistake 1: Rushing Through Practical
**What happens:** Operator skips steps to go faster
**How to fix:** Pause, walk through checklist slowly, emphasize precision over speed
**Root cause:** Anxiety about time limit (reassure: no time pressure)

### Mistake 2: Weak Understanding of "Why"
**What happens:** Operator knows "how" but not "why" (high quiz failure risk)
**How to fix:** Explain business impact - food safety, taste, consistency, customer trust
**Root cause:** Theory section too dry (use stories + examples)

### Mistake 3: Overconfidence After Passing
**What happens:** Operator cuts corners post-certification
**How to fix:** Spot-check performance monthly, review SOP during team huddles
**Root cause:** Treat certification as "end" not "start" (it's a baseline)

---
## Multilingual Support (Thai/English)

All modules provide side-by-side Thai/English:

```
## ทฤษฎี / Theory

### ความสำคัญ / Why This Matters
[Thai paragraph]
[English paragraph]

### วัตถุประสงค์การเรียน / Learning Objectives
1. [Thai objective]
   - [English objective]
```

**Vocabulary Table Format:**
| ภาษาไทย | English | Definition |
|--------|---------|-----------|
| ระดับความเป็นกรด | pH Level | Measure of acidity (0-14 scale) |

**Quiz Questions:**
```json
{
  "question_th": "อุณหภูมิที่เหมาะสม...",
  "question_en": "The ideal temperature..."
}
```

Operators can choose quiz language: Thai, English, or Mixed.
