# Skill Eval Review Workflow

ไฟล์ canonical สำหรับ eval catalog อยู่ที่ [.github/skills/evals/evals.json](.github/skills/evals/evals.json)

ไฟล์ source สำหรับ review payload ควรอยู่ที่ `.github/skills/evals/report-data.json` เมื่อ bootstrap workflow นี้เสร็จแล้ว

ไฟล์ review UI แบบ standalone อยู่ที่ [.github/skills/eval-review.html](.github/skills/eval-review.html) และเก็บ `EMBEDDED_DATA` ไว้ในตัวเอง จึง drift จาก catalog ได้ถ้าไม่มีขั้นตอน sync ชัดเจน

## Commands

ใช้คำสั่งนี้เพื่อ refresh report จาก catalog ปัจจุบัน:

```bash
node scripts/generateSkillEvalReview.mjs
```

ถ้ามี `report-data.json` อยู่แล้ว command นี้จะใช้ไฟล์นั้นเป็น source ของ `EMBEDDED_DATA` โดยอัตโนมัติ

ใช้คำสั่งนี้เพื่อตรวจว่า HTML drift จาก catalog หรือไม่ โดยไม่เขียนไฟล์:

```bash
node scripts/generateSkillEvalReview.mjs --check
```

ใช้คำสั่งนี้เพื่อ extract `EMBEDDED_DATA` จาก HTML ปัจจุบันออกมาเป็น source JSON แบบแก้ไขต่อได้:

```bash
node scripts/extractSkillEvalReviewData.mjs
```

ถ้ามี npm script alias อยู่ใน workspace สามารถใช้ alias เหล่านั้นแทน direct node command ได้ แต่ workflow นี้ไม่ควรผูกว่าต้องมี `package.json` script เสมอไป

## Optional Report Data Input

ถ้ามี benchmark payload หรือ embedded review payload ชุดใหม่อยู่ใน JSON แยก ให้ inject เข้า report พร้อม sync catalog metadata ด้วย:

```bash
node scripts/generateSkillEvalReview.mjs --report-data path/to/report-data.json
```

payload นี้ควรอยู่ใน shape เดียวกับ `EMBEDDED_DATA` ใน [.github/skills/eval-review.html](.github/skills/eval-review.html)

ถ้าต้องการ bootstrap source file จาก report เดิมใน repo ให้รัน extract command หนึ่งครั้ง แล้วค่อยแก้ `.github/skills/evals/report-data.json` ต่อไป

## What The Script Does

`scripts/generateSkillEvalReview.mjs` จะ:

1. อ่าน eval catalog จาก [.github/skills/evals/evals.json](.github/skills/evals/evals.json)
2. อ่าน embedded data จาก `.github/skills/evals/report-data.json` ถ้ามี หรืออ่านจาก [.github/skills/eval-review.html](.github/skills/eval-review.html) ถ้ายังไม่มี source JSON
3. regenerate `EVAL_CATALOG` block ให้ตรงกับ catalog ปัจจุบัน
4. sync `EMBEDDED_DATA.skill_name` และ `benchmark.metadata.skill_name`
5. derive `benchmark.metadata.evals_run` ใหม่จาก benchmark runs ที่ฝังอยู่

`scripts/extractSkillEvalReviewData.mjs` จะ:

1. อ่าน [.github/skills/eval-review.html](.github/skills/eval-review.html)
2. extract ค่า `EMBEDDED_DATA`
3. เขียนออกเป็น `.github/skills/evals/report-data.json`

## Limitation

script นี้ sync catalog metadata และ report payload ที่มีอยู่แล้ว แต่ไม่ได้รัน benchmark เอง

ถ้า workspace นี้ยังไม่มี benchmark runner/generator ภายนอก Report HTML จะยังคงเป็น partial snapshot ได้ และ UI จะต้องบอก coverage drift อย่างตรงไปตรงมา