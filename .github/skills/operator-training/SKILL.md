# Operator Training

Creates training materials and manages operator onboarding for Thai Curry Cloud Kitchen franchise branches. Produces certification programs, SOP quizzes, and progress tracking.

---
## Frontmatter

```yaml
name: operator-training
description: Create training modules, certifications, and SOP quizzes for operators
triggers:
  - training
  - onboarding
  - certification
  - อบรม
  - ฝึกอบรม
  - station cert
  - operator
  - พนักงานใหม่
  - quiz
  - สอบ
category: people
commands:
  - /create-training-module
  - /gen-sop-quiz
  - /station-cert-tracker
  - /training-progress
```

---
## Overview

Operator training ensures every team member at franchise branches can:
1. Understand curry paste production science (theory)
2. Execute production SOPs with precision (practical)
3. Pass station certification exams (assessment)

The training system consists of **6 station certifications** covering the kitchen assembly line:

| Station | Role | Certification |
|---------|------|---------------|
| 1 | Ingredient Prep | SOP-01: Ingredient Weighing & Prep |
| 2 | Paste Assembly | SOP-02: Thermal Kinetics & Blending |
| 3 | Quality Control | SOP-03: Lab Testing & Parameter Verification |
| 4 | Packaging | SOP-04: Packaging & Labeling |
| 5 | Batch Documentation | SOP-05: HACCP & Traceability Logging |
| 6 | Equipment Maintenance | SOP-06: Machine Cleaning & Maintenance |

---
## Training Module Structure

Each module follows: **Theory → Practical → Assessment**

### 1. Theory (Knowledge Base)
- 5-15 minute video or written guide
- Science background (why we do it, not just how)
- Key terminology in Thai + English
- Safety warnings highlighted

### 2. Practical (Hands-On)
- Step-by-step SOP execution
- Checkpoints for trainer to verify
- Real-world scenarios and common mistakes
- Partner or solo practice options

### 3. Assessment (Quiz + Practical Exam)
- 15-20 question multiple choice
- Practical demonstration (observed by trainer)
- Score required to pass: 80% written + 90% practical
- Recertification every 12 months

---
## Station Certification Schema

```sql
-- Operators table
CREATE TABLE operators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL,
  name_th TEXT NOT NULL,
  name_en TEXT,
  hire_date DATE NOT NULL,
  role TEXT DEFAULT 'operator',
  created_at TIMESTAMP DEFAULT now()
);

-- Station certifications table
CREATE TABLE station_certifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id UUID NOT NULL REFERENCES operators(id),
  station_number INT (1-6),
  certification_name TEXT, -- "SOP-01: Ingredient Prep"
  passed_written_quiz BOOLEAN DEFAULT false,
  written_score INT (0-100),
  passed_practical_exam BOOLEAN DEFAULT false,
  practical_score INT (0-100),
  certified_date TIMESTAMP,
  expires_at TIMESTAMP, -- 12 months after certified_date
  trainer_id UUID REFERENCES operators(id), -- who certified
  notes TEXT,
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now()
);

-- Quiz responses table
CREATE TABLE quiz_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id UUID NOT NULL REFERENCES operators(id),
  quiz_id TEXT, -- "SOP-01-quiz-v1"
  question_number INT,
  selected_answer TEXT,
  is_correct BOOLEAN,
  completed_at TIMESTAMP DEFAULT now()
);

-- Training progress tracker
CREATE TABLE training_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id UUID NOT NULL REFERENCES operators(id),
  module_id TEXT, -- "SOP-01"
  theory_completed BOOLEAN DEFAULT false,
  theory_completed_at TIMESTAMP,
  practical_completed BOOLEAN DEFAULT false,
  practical_completed_at TIMESTAMP,
  assessment_scheduled_date DATE,
  created_at TIMESTAMP DEFAULT now()
);
```

---
## SOP Quiz Generator

### How to Create a Quiz from an SOP

Given an existing SOP document (e.g., SOP-02.md), generate 15-20 quiz questions:

#### Step 1: Extract Key Concepts
Read through SOP and identify **5 critical concepts**:
```
From SOP-02: "Thermal Kinetics & Blending"

Concept 1: Proper temperature range for curry paste (60-70°C)
Concept 2: Blending time for CP-01 (240 seconds)
Concept 3: Recognizing separation (visual check every 60 seconds)
Concept 4: Emergency shutdown procedure (stop, cool, drain)
Concept 5: Cleaning protocol post-blend (flush system within 5 mins)
```

#### Step 2: Generate 3 Question Types

**Type A: Knowledge (Definition)**
```
Q1. What is the ideal temperature range for blending CP-01?
A) 40-50°C
B) 60-70°C ✓
C) 80-90°C
D) 100°C+
```

**Type B: Application (Scenario)**
```
Q8. You're blending CP-02 and notice the mixture separating at 90 seconds.
What should you do first?
A) Stop and restart from beginning
B) Add more water
C) Check temperature and visual consistency ✓
D) Continue blending for full 240 seconds
```

**Type C: Safety (Critical)**
```
Q15. The blender malfunctions and won't stop. What is the emergency procedure?
A) Call maintenance, keep blender running
B) Hit emergency stop button, shut off power, drain contents ✓
C) Wait 5 minutes for it to stop
D) Add cold water to cool down
```

#### Step 3: Build JSON Quiz File
```json
{
  "id": "SOP-02-quiz-v1",
  "title": "SOP-02: Thermal Kinetics & Blending - Assessment",
  "sop": "SOP-02",
  "station": 2,
  "language": "th_en",
  "passing_score": 80,
  "time_limit_minutes": 20,
  "questions": [
    {
      "number": 1,
      "type": "knowledge",
      "question_th": "อุณหภูมิที่เหมาะสมสำหรับการผสมพาสตาแกงสีเขียว (CP-01) คือ?",
      "question_en": "What is the ideal temperature for blending Green Curry paste (CP-01)?",
      "options": [
        { "letter": "A", "text_th": "40-50°C", "text_en": "40-50°C", "correct": false },
        { "letter": "B", "text_th": "60-70°C", "text_en": "60-70°C", "correct": true },
        { "letter": "C", "text_th": "80-90°C", "text_en": "80-90°C", "correct": false },
        { "letter": "D", "text_th": "100°C+", "text_en": "100°C+", "correct": false }
      ]
    }
  ]
}
```

---
## Progress Tracking Schema

Each operator has a **training progress dashboard**:

```
Operator: Somchai K.
Branch: Branch-001 (Bangkok)
Hire Date: 2024-03-15

Station Certifications Status:
┌─────────────────────────────────────┬──────────┬──────────┬────────────┐
│ Station                             │ Theory   │ Practical│ Certified  │
├─────────────────────────────────────┼──────────┼──────────┼────────────┤
│ 1. Ingredient Prep                  │ ✓ Done   │ ✓ Pass   │ ✓ 2024-03-25 │
│ 2. Thermal Kinetics & Blending      │ ✓ Done   │ → In Prog│ ⏳ Pending   │
│ 3. Lab Testing & QC                 │ → In Prog│ ○ Not St │ ○ Not Cert  │
│ 4. Packaging & Labeling             │ ○ Not St │ ○ Not St │ ○ Not Cert  │
│ 5. HACCP & Traceability             │ ○ Not St │ ○ Not St │ ○ Not Cert  │
│ 6. Equipment Maintenance            │ ○ Not St │ ○ Not St │ ○ Not Cert  │
└─────────────────────────────────────┴──────────┴──────────┴────────────┘

Overall Progress: 33% (2 of 6 stations certified)
Estimated Completion: 2024-05-15
```

---
## Worked Examples

### Example 1: Create Training Module (SOP-03: Lab Testing & QC)

**Step 1: Outline module structure**
```
Title: SOP-03: Lab Testing & Quality Control

Theory (10 mins):
- Why lab testing matters (food safety, consistency)
- 5 parameters: pH, Brix, SHU, yield, sensory
- Equipment introduction (pH meter, refractometer, etc.)
- Safety when handling acids/bases

Practical (30 mins):
- Demo: How to measure pH
- Practice: Measure 3 samples with trainer
- Demo: How to record results in system
- Scenario: What if pH out of range?

Assessment:
- 15-question quiz (knowledge + scenarios)
- Practical demo: measure unknown sample, record result
- Pass requirement: 80% written + 90% practical
```

**Step 2: Create module document**
```markdown
# SOP-03: Lab Testing & Quality Control

## Theory Section

### Why Lab Testing?
Testing ensures every batch meets safety & quality standards...

**Key Vocabulary:**
- pH (ระดับความเป็นกรด): Measure of acidity/alkalinity
- Brix (บริกซ์): Sugar content measurement
- SHU (สกูวิล): Spice heat units

### Five Critical Parameters

| Parameter | Normal Range | Too Low | Too High |
|-----------|--------------|---------|----------|
| pH        | 3.8-4.2      | Risk of spoilage | Bitter taste |
| Brix      | 10-14        | Weak flavor | Too sweet |
| SHU       | 80,000-120,000 | Bland | Too spicy |
| Yield     | 85%+ | Waste | Over-extraction |
| Sensory   | 85+ score | Reject batch | Approve |

### Equipment Setup
1. Calibrate pH meter with standard solutions
2. Check refractometer lens for cracks
3. Prepare waste container for acid samples

## Practical Section

### Hands-On: Measuring pH

**Trainer Demo (5 mins):**
1. Power on pH meter
2. Take sample from batch container
3. Insert probe into sample
4. Wait for reading to stabilize
5. Record value in system

**Student Practice (15 mins):**
- Measure provided samples A, B, C
- Record each reading
- Explain what each reading means

**Checkpoint:** "What would you do if pH was 3.2?" (Too acidic → reject)

### Scenario: Batch Fails QC
**Situation:** Your measurement shows pH 3.1 (too acidic)

**What now?**
A) Report to supervisor, mark batch as rejected ✓
B) Re-measure to make sure (2nd check)
C) Add base to adjust (document change)
D) All of above (check lab protocol)

## Assessment Section

See SOP-03-quiz-v1 (15 questions, 20-minute time limit)
```

**Step 3: Register in training system**
```json
{
  "module_id": "SOP-03",
  "title": "Lab Testing & Quality Control",
  "station": 3,
  "duration_theory_minutes": 10,
  "duration_practical_minutes": 30,
  "duration_assessment_minutes": 20,
  "quiz_id": "SOP-03-quiz-v1",
  "quiz_questions_count": 15,
  "passing_written_score": 80,
  "passing_practical_score": 90,
  "recertification_months": 12,
  "created_at": "2024-04-11",
  "last_updated_at": "2024-04-11"
}
```

### Example 2: Generate SOP Quiz (SOP-01: Ingredient Prep)

**SOP-01 Key Concepts:**
1. Scale calibration (accuracy to 0.1g)
2. Ingredient storage temperature (4-8°C fridge)
3. Expiration date checking (no expired items)
4. Weighing accuracy (reweigh if >2% variance)
5. Cross-contamination prevention (clean between items)

**Generated Quiz (JSON):**
```json
{
  "id": "SOP-01-quiz-v1",
  "sop": "SOP-01",
  "title": "SOP-01: Ingredient Prep & Weighing",
  "time_limit_minutes": 15,
  "passing_score": 80,
  "questions": [
    {
      "number": 1,
      "type": "knowledge",
      "question": "Scale calibration must be accurate to within?",
      "options": ["0.01g", "0.1g", "1g", "10g"],
      "correct_answer": "B"
    },
    {
      "number": 5,
      "type": "scenario",
      "question": "You're prepping for CP-02. First ingredient weighs 250.5g. Scale shows 254.2g on reweigh. What do you do?",
      "options": [
        "Use the 254.2g reading",
        "Use the 250.5g reading (first measurement)",
        "Report scale malfunction, recalibrate, reweigh all ingredients",
        "Average the two readings (252.35g)"
      ],
      "correct_answer": "C"
    },
    {
      "number": 12,
      "type": "safety",
      "question": "You notice galangal arriving today was stored at room temperature yesterday. What action?",
      "options": [
        "Use it, should be fine",
        "Mark as spoiled, do not use, report to supervisor",
        "Rinse with cold water and use",
        "Blend immediately to prevent spoilage"
      ],
      "correct_answer": "B"
    }
  ]
}
```

---
## Next Steps
- See **references/training-modules.md** for detailed module templates
- Use `/create-training-module` to build new station certs
- Use `/gen-sop-quiz` to auto-generate quizzes from existing SOPs
- Use `/training-progress` to check operator certification status
