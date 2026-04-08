# PK02: Mu Hong Phuket Process / Thermal / CCP Candidate Draft

## 1. Document Metadata

| Field | Draft Value |
| --- | --- |
| Family code | `PF-MU-HONG-PHUKET` |
| Package version | `KP-MU-HONG-PHUKET-2026.04-R1` |
| Doc code | `PK02` |
| Document type | `process` |
| Projection scope | `reference_only` |

## 2. Process Split That Belongs In System

ส่วน process ของ Mu Hong ควรถูกเก็บในชั้นนี้ ไม่ใช่เข้า runtime ตรง ๆ โดยแตกเป็นหัวข้อย่อยดังนี้:

1. pre-processing phase
2. blanching
3. sequential brining / marination
4. searing and caramelization
5. initial simmer
6. slow braise
7. final reduction

## 3. Operating Window Candidate Table

ค่าด้านล่างเป็น candidate process window จากข้อความที่ผู้ใช้ให้เท่านั้น

| Step | Draft window | Intended effect | Status |
| --- | --- | --- | --- |
| Blanching | 100°C for 5-8 min | remove scum and improve sauce clarity | candidate |
| Marination | at least 90 min | sequential brining and flavor penetration | candidate |
| Searing & caramelization | 150-165°C for 15 min | Maillard and caramel development | candidate |
| Initial simmer | 95-100°C for 30 min | early muscle-fiber breakdown | candidate |
| Slow braise | 85-90°C for 120-180 min | collagen hydrolysis to gelatin | candidate |
| Final reduction | 105-110°C for 15 min | glaze viscosity and concentration | candidate |

## 4. Draft Hazard / Control Matrix

| Step | Hazard focus | Draft control type | Monitoring draft | Corrective action draft |
| --- | --- | --- | --- | --- |
| Receiving and cleaning | raw contamination | prerequisite program | receiving log and visual check | reject or hold raw material |
| Blanch and braise | under-process of pork | thermal-process candidate | time plus center-temp validation plan | extend process or hold batch |
| Caramelization phase | burning / bitter development / unsafe overheat | quality and safety candidate | pan temp and visual browning | stop, discard burned phase, restart batch if necessary |
| Cooling after cook | danger-zone exposure | CCP candidate | cooling log and core-temp checkpoints | reject if cooling curve fails |
| Vacuum pouch packing | seal failure / reduced-oxygen misuse | packaging-safety candidate | seal inspection and storage assignment | hold or reject affected lot |

## 5. High-Risk Claims To Separate Into `scientific_claims`

1. collagen denatures around 60-70°C and becomes gelatin under the stated process window
2. weak-acid soy environment accelerates collagen bond breakdown
3. pressure cooker 115°C / 20 min gives equivalent texture to 3-hour braise
4. Maillard optimal range 140-165°C and acrylamide risk above 180°C

ข้อความเหล่านี้มีค่าสูง แต่ยังไม่ควรถูกใช้เป็น live operational truth ถ้ายังไม่มี validation study ที่ผูกกับอุปกรณ์และ package form ที่ใช้งานจริง

## 6. Why This Is Not Runtime Yet

แม้ source จะดูเหมือน SOP สมบูรณ์ แต่ระบบปัจจุบันควรมองมันเป็น `document draft` เพราะยังขาด:

1. validated center-temp monitoring method
2. product-specific cooling and packaging path
3. CCP designation ที่ผูกกับ measurable critical limit จริง
4. evidence ว่า pressure shortcut path ใช้แทน slow braise ได้จริงใน quality window เดียวกัน