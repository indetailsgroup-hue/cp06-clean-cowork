import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDs01SuggestedInputFromText, importDs01SourceFile } from './ds01SourceImport';

const getDocumentMock = vi.fn();

vi.mock('pdfjs-dist/build/pdf.mjs', () => ({
  getDocument: (...args: unknown[]) => getDocumentMock(...args),
  GlobalWorkerOptions: {
    workerSrc: '',
  },
}));

vi.mock('pdfjs-dist/build/pdf.worker.mjs?url', () => ({
  default: '/mock-pdf-worker.mjs',
}));

describe('ds01SourceImport', () => {
  beforeEach(() => {
    getDocumentMock.mockReset();
  });

  it('derives DS-01 intake suggestions from imported text', () => {
    const imported = buildDs01SuggestedInputFromText('mu-hong-phuket.docx', [
      'DS-01 Mu Hong Phuket',
      'Heritage menu with full dish assembly and Peranakan identity context',
      'Ingredient specification for pork belly, palm sugar, soy sauce, garlic, and black pepper',
      'Thermal path includes blanching, slow braise, and final reduction at controlled temperatures',
      'Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation',
      'Cloud kitchen assembly and dispatch model targets a 90-second serving lane',
    ].join('\n'));

    expect(imported.suggestedInput.workingTitle).toBe('Mu Hong Phuket');
    expect(imported.suggestedInput.domainType).toBe('menu_family');
    expect(imported.extractionQuality).toBe('ok');
    expect(imported.suggestedInput.sourceHighlights).toContain('Heritage menu with full dish assembly');
    expect(imported.suggestedInput.pk01Outline).toContain('Formulation / ingredient specification');
    expect(imported.suggestedInput.pk02Outline).toContain('Thermal and operating windows');
    expect(imported.suggestedInput.pk03Outline).toContain('Shelf-life and storage candidate');
    expect(imported.suggestedInput.riskyClaims).toContain('Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation');
  });

  it('classifies dessert and sauce signals into the expected domain types', () => {
    const dessert = buildDs01SuggestedInputFromText('dessert.txt', [
      'DS-01 Pandan Mango Sticky Rice',
      'Dessert module for mango assembly and coconut topping',
    ].join('\n'));
    const sauce = buildDs01SuggestedInputFromText('master-sauce.txt', [
      'Master Sauce Encyclopedia',
      'Sauce line for batch production and quality control',
    ].join('\n'));

    expect(dessert.suggestedInput.domainType).toBe('dessert_line');
    expect(sauce.suggestedInput.domainType).toBe('master_sauce');
  });

  it('maps structured section cues into PK outlines instead of relying on corpus heuristics only', () => {
    const imported = buildDs01SuggestedInputFromText('mu-hong-structured.txt', [
      'DS-01 Mu Hong Phuket',
      '1. Product Identity and Intended Market',
      '2. Ingredient Specification and Allergen Review',
      '3. Process Flow and Thermal Path',
      '4. Cooling, CCP Candidate, and Monitoring Plan',
      '5. Packaging, Shelf-Life, and Cultural Context',
    ].join('\n'));

    expect(imported.suggestedInput.pk01Outline).toContain('Product Identity and Intended Market');
    expect(imported.suggestedInput.pk01Outline).toContain('Ingredient Specification and Allergen Review');
    expect(imported.suggestedInput.pk02Outline).toContain('Process Flow and Thermal Path');
    expect(imported.suggestedInput.pk02Outline).toContain('Cooling, CCP Candidate, and Monitoring Plan');
    expect(imported.suggestedInput.pk03Outline).toContain('Packaging, Shelf-Life, and Cultural Context');
    expect(imported.previewParagraphs.join('\n')).toContain('Packaging, Shelf-Life, and Cultural Context');
    expect(imported.detectedSignals.find((bucket) => bucket.docCode === 'PK03')?.sectionHeadings).toContain('Packaging, Shelf-Life, and Cultural Context');
  });

  it('uses matrix-like source rows to infer richer PK outlines and prioritize risky claim rows', () => {
    const imported = buildDs01SuggestedInputFromText('mu-hong-matrix.txt', [
      'DS-01 Mu Hong Phuket',
      'Ingredient Code | Raw Material | Weight %',
      'MAT-01 | Pork Belly | 50%',
      'Slow braise | 85-90°C | 120-180 min | candidate',
      'Cooling path | core <=4°C | within 90 min',
      '0-20 sec: portion rice 150 g',
      'Chilled vacuum pack | 2-4°C | 14-21 days | candidate',
      '80-90 sec: seal + label + rider handoff',
    ].join('\n'));

    expect(imported.suggestedInput.pk01Outline).toContain('Ingredient / BOM table cues from source');
    expect(imported.suggestedInput.pk02Outline).toContain('Operating window / thermal matrix from source');
    expect(imported.suggestedInput.pk02Outline).toContain('Assembly timeline cues from source');
    expect(imported.suggestedInput.pk03Outline).toContain('Shelf-life / storage matrix from source');
    expect(imported.previewParagraphs.join('\n')).toContain('Slow braise | 85-90°C | 120-180 min | candidate');
    expect(imported.previewParagraphs.join('\n')).toContain('Chilled vacuum pack | 2-4°C | 14-21 days | candidate');
    expect(imported.suggestedInput.riskyClaims).toContain('Chilled vacuum pack | 2-4°C | 14-21 days | candidate');
    expect(imported.detectedSignals.find((bucket) => bucket.docCode === 'PK02')?.matrixRows).toContain('Slow braise | 85-90°C | 120-180 min | candidate');
    expect(imported.detectedSignals.find((bucket) => bucket.docCode === 'PK03')?.matrixRows).toContain('Chilled vacuum pack | 2-4°C | 14-21 days | candidate');
  });

  it('imports PDF text sources when the file contains an extractable text layer', async () => {
    const cleanupMock = vi.fn();
    const destroyDocumentMock = vi.fn();
    const destroyLoadingTaskMock = vi.fn();

    getDocumentMock.mockReturnValue({
      promise: Promise.resolve({
        numPages: 2,
        async getPage(pageNumber: number) {
          return {
            async getTextContent() {
              return pageNumber === 1
                ? {
                  items: [
                    { str: 'DS-01 Mu Hong Phuket', hasEOL: true },
                    { str: 'Heritage menu with full dish assembly and Peranakan identity context', hasEOL: true },
                  ],
                }
                : {
                  items: [
                    { str: 'Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation', hasEOL: true },
                    { str: 'Cloud kitchen assembly and dispatch model targets a 90-second serving lane', hasEOL: true },
                  ],
                };
            },
          };
        },
        cleanup: cleanupMock,
        destroy: destroyDocumentMock,
      }),
      destroy: destroyLoadingTaskMock,
    });

    const imported = await importDs01SourceFile(new File([
      new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    ], 'mu-hong.pdf', { type: 'application/pdf' }));

    expect(imported.sourceType).toBe('pdf');
    expect(imported.suggestedInput.workingTitle).toBe('Mu Hong Phuket');
    expect(imported.suggestedInput.riskyClaims).toContain('Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation');
    expect(imported.extractionQuality).toBe('ok');
    expect(imported.warnings).toEqual([]);
    expect(getDocumentMock).toHaveBeenCalledWith({
      data: expect.any(Uint8Array),
    });
    expect(cleanupMock).toHaveBeenCalledTimes(1);
    expect(destroyDocumentMock).toHaveBeenCalledTimes(1);
    expect(destroyLoadingTaskMock).toHaveBeenCalledTimes(1);
  });

  it('marks sparse PDF extraction as low confidence', async () => {
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve({
        numPages: 2,
        async getPage(pageNumber: number) {
          return {
            async getTextContent() {
              return pageNumber === 1
                ? {
                  items: [
                    { str: 'Mu Hong Phuket', hasEOL: true },
                  ],
                }
                : {
                  items: [
                    { str: 'CCP', hasEOL: true },
                    { str: '21 days', hasEOL: true },
                  ],
                };
            },
          };
        },
      }),
    });

    const imported = await importDs01SourceFile(new File([
      new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    ], 'sparse.pdf', { type: 'application/pdf' }));

    expect(imported.sourceType).toBe('pdf');
    expect(imported.extractionQuality).toBe('low');
    expect(imported.warnings).toContain('PDF text layer ค่อนข้างบางกว่าที่คาด ควรตรวจ scaffold เทียบไฟล์ต้นฉบับอีกครั้ง');
  });

  it('marks fragmented PDF extraction as review when text is present but split oddly', async () => {
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        async getPage() {
          return {
            async getTextContent() {
              return {
                items: [
                  { str: 'Mu Hong', hasEOL: true },
                  { str: 'Phuket', hasEOL: true },
                  { str: 'Peranakan heritage', hasEOL: true },
                  { str: 'Cloud kitchen assembly and dispatch model for pork belly braise with palm sugar reduction and service lane packaging', hasEOL: true },
                  { str: 'Thermal path includes blanching, braise reduction, cooling, and label note candidate for further review', hasEOL: true },
                  { str: 'Shelf life 21 days', hasEOL: true },
                ],
              };
            },
          };
        },
      }),
    });

    const imported = await importDs01SourceFile(new File([
      new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    ], 'fragmented.pdf', { type: 'application/pdf' }));

    expect(imported.sourceType).toBe('pdf');
    expect(imported.extractionQuality).toBe('review');
    expect(imported.warnings).toContain('PDF text ถูกแตกเป็น fragment สั้นจำนวนมาก อาจทำให้ section headings หรือ tables เพี้ยนได้');
  });

  it('returns an OCR recovery shell when a scanned PDF has no extractable text layer', async () => {
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        async getPage() {
          return {
            async getTextContent() {
              return {
                items: [],
              };
            },
          };
        },
      }),
    });

    const imported = await importDs01SourceFile(new File([
      new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    ], 'mu-hong-scan.pdf', { type: 'application/pdf' }));

    expect(imported.sourceType).toBe('pdf');
    expect(imported.extractionQuality).toBe('low');
    expect(imported.recoveryMode).toBe('ocr_required');
    expect(imported.paragraphCount).toBe(0);
    expect(imported.previewParagraphs).toEqual([]);
    expect(imported.suggestedInput.sourceReference).toContain('OCR recovery pending');
    expect(imported.warnings).toContain('PDF นี้ไม่พบ text layer ที่ใช้สร้าง DS-01 scaffold ได้ อาจเป็นไฟล์สแกนภาพล้วน');
    expect(imported.warnings).toContain('เปิด OCR recovery mode แล้ว: วาง OCR / extracted text ใต้ Source Import เพื่อ parse ต่อในหน้าเดียว');
  });

  it('returns an OCR recovery shell when the source file is an image upload', async () => {
    const imported = await importDs01SourceFile(new File([
      new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    ], 'massaman-photo.png', { type: 'image/png' }));

    expect(imported.sourceType).toBe('image');
    expect(imported.extractionQuality).toBe('low');
    expect(imported.recoveryMode).toBe('ocr_required');
    expect(imported.paragraphCount).toBe(0);
    expect(imported.previewParagraphs).toEqual([]);
    expect(imported.suggestedInput.sourceReference).toContain('OCR recovery pending');
    expect(imported.warnings).toContain('ไฟล์ภาพนี้ต้องใช้ OCR ก่อนจึงจะสร้าง DS-01 scaffold ต่อได้');
    expect(imported.warnings).toContain('เปิด OCR recovery mode แล้ว: รัน embedded OCR หรือวาง OCR / extracted text ใต้ Source Import เพื่อ parse ต่อในหน้าเดียว');
    expect(getDocumentMock).not.toHaveBeenCalled();
  });
});