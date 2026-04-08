import { describe, expect, it } from 'vitest';
import {
  buildDs01IntakeDraftBundle,
  buildDs01IntakeExportJson,
  buildDs01IntakeExportMarkdown,
  createDefaultDs01IntakeInput,
} from './ds01Intake';

describe('ds01Intake', () => {
  it('builds a stable draft bundle with package and document scaffolds', () => {
    const bundle = buildDs01IntakeDraftBundle({
      ...createDefaultDs01IntakeInput(),
      workingTitle: 'Mu Hong Phuket',
      sourceLabel: 'Original Mu Hong dossier',
      sourceReference: 'user upload',
      sourceHighlights: 'Heritage menu with full dish assembly\nCloud-kitchen 90-second serving logic',
      pk01Outline: 'Product identity\nNormalized formulation',
      pk02Outline: 'Thermal path\nCooling path\nCCP candidate',
      pk03Outline: 'Packaging path\nShelf-life candidate',
      riskyClaims: 'Vacuum shelf life 21 days\nPressure shortcut equals 3-hour braise',
    }, {
      sourceProvenance: {
        sourceFileName: 'mu-hong-photo.png',
        sourceType: 'image',
        intakeMethod: 'file_import',
        recoveryFlow: 'ocr_recovery',
        ocrMethod: 'embedded_ocr',
        extractionQuality: 'review',
        ocrPageCount: 1,
        ocrAverageConfidence: 78.2,
        warnings: ['Parser scaffold รอบนี้สร้างจาก embedded OCR'],
        sourceReference: 'Imported from mu-hong-photo.png via embedded OCR text',
      },
    });

    expect(bundle.familyCode).toBe('PF-MU-HONG-PHUKET');
    expect(bundle.packageVersion).toBe('KP-MU-HONG-PHUKET-2026.04-R1');
    expect(bundle.documents).toHaveLength(3);
    expect(bundle.documents[0]?.payload.doc_code).toBe('PK01');
    expect(bundle.documents[1]?.payload.sections).toHaveLength(3);
    expect(bundle.riskyClaims).toEqual([
      'Vacuum shelf life 21 days',
      'Pressure shortcut equals 3-hour braise',
    ]);
    expect(bundle.sourceProvenance).toMatchObject({
      sourceFileName: 'mu-hong-photo.png',
      sourceType: 'image',
      ocrMethod: 'embedded_ocr',
      ocrAverageConfidence: 78.2,
    });
  });

  it('exports JSON and Markdown scaffolds from the generated bundle', () => {
    const bundle = buildDs01IntakeDraftBundle({
      ...createDefaultDs01IntakeInput(),
      workingTitle: 'Pandan Mango Sticky Rice',
      riskyClaims: 'Shelf life 4 hours at room temperature',
    }, {
      sourceProvenance: {
        sourceFileName: 'massaman-photo.png',
        sourceType: 'image',
        intakeMethod: 'file_import',
        recoveryFlow: 'ocr_recovery',
        ocrMethod: 'embedded_ocr',
        extractionQuality: 'review',
        ocrPageCount: 1,
        ocrAverageConfidence: 81.4,
        warnings: [],
        sourceReference: 'Imported from massaman-photo.png via embedded OCR text',
      },
    });

    expect(buildDs01IntakeExportJson(bundle)).toMatchObject({
      schemaVersion: 1,
      type: 'ds01_intake_scaffold',
      packageShell: {
        family_code: 'PF-PANDAN-MANGO-STICKY-RICE',
        projection_scope: 'reference_only',
        source_provenance: expect.objectContaining({
          sourceType: 'image',
          ocrMethod: 'embedded_ocr',
        }),
      },
      sourceProvenance: expect.objectContaining({
        sourceFileName: 'massaman-photo.png',
      }),
    });
    expect(buildDs01IntakeExportMarkdown(bundle)).toContain('# DS-01 Intake Scaffold: Pandan Mango Sticky Rice Draft Knowledge Package');
    expect(buildDs01IntakeExportMarkdown(bundle)).toContain('## Risky Claims To Review');
    expect(buildDs01IntakeExportMarkdown(bundle)).toContain('## Source Provenance');
    expect(buildDs01IntakeExportMarkdown(bundle)).toContain('embedded OCR 81.4%');
  });
});