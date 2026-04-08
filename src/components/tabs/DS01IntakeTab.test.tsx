import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { normalizeAppAccessClaims } from '../../data/accessControl';
import { createLocalOnlyBackendSnapshot } from '../../data/agentControlPlaneBackend';
import { loadPendingAgentControlPlaneWorkflowJump } from '../../data/agentControlPlaneNavigation';
import { DS01IntakeTab } from './DS01IntakeTab';
import { loadAgentControlPlaneState } from '../../data/agentControlPlaneStore';

const downloadTextFileMock = vi.fn();
const loadAgentControlPlaneBackendSnapshotMock = vi.fn();
const seedDs01IntakeLiveWorkflowMock = vi.fn();
const getDocumentMock = vi.fn();
const runDs01EmbeddedPdfOcrMock = vi.fn();

vi.mock('../../utils/downloadTextFile', () => ({
  downloadTextFile: (...args: unknown[]) => downloadTextFileMock(...args),
}));

vi.mock('../../data/ds01EmbeddedOcr', () => ({
  ds01EmbeddedOcrAbortErrorMessage: 'ยกเลิก embedded OCR แล้ว',
  runDs01EmbeddedPdfOcr: (...args: unknown[]) => runDs01EmbeddedPdfOcrMock(...args),
}));

vi.mock('pdfjs-dist/build/pdf.mjs', () => ({
  getDocument: (...args: unknown[]) => getDocumentMock(...args),
  GlobalWorkerOptions: {
    workerSrc: '',
  },
}));

vi.mock('pdfjs-dist/build/pdf.worker.mjs?url', () => ({
  default: '/mock-pdf-worker.mjs',
}));

vi.mock('../../data/agentControlPlaneBackend', async () => {
  const actual = await vi.importActual<typeof import('../../data/agentControlPlaneBackend')>('../../data/agentControlPlaneBackend');

  return {
    ...actual,
    loadAgentControlPlaneBackendSnapshot: (...args: unknown[]) => loadAgentControlPlaneBackendSnapshotMock(...args),
    seedDs01IntakeLiveWorkflow: (...args: unknown[]) => seedDs01IntakeLiveWorkflowMock(...args),
  };
});

describe('DS01IntakeTab', () => {
  beforeEach(() => {
    downloadTextFileMock.mockReset();
    loadAgentControlPlaneBackendSnapshotMock.mockReset();
    seedDs01IntakeLiveWorkflowMock.mockReset();
    getDocumentMock.mockReset();
    runDs01EmbeddedPdfOcrMock.mockReset();
    loadAgentControlPlaneBackendSnapshotMock.mockResolvedValue(createLocalOnlyBackendSnapshot());
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('renders the guided intake workspace and updates the scaffold preview', async () => {
    const user = userEvent.setup();

    render(<DS01IntakeTab />);

    expect(screen.getByText(/DS-01 Guided Intake Workspace/i)).not.toBeNull();
    expect(screen.getByText(/เปลี่ยนเอกสารเมนูใหม่ให้เป็น governed draft package/i)).not.toBeNull();
    expect(screen.getByText('PF-NEW-DS-01-MENU-INTAKE')).not.toBeNull();

    await user.clear(screen.getByLabelText('Working title'));
    await user.type(screen.getByLabelText('Working title'), 'Mu Hong Phuket');
    await user.type(screen.getByLabelText('Risky claims'), 'Vacuum shelf life 21 days');

    expect(screen.getByText('PF-MU-HONG-PHUKET')).not.toBeNull();
    expect(screen.getAllByText('Vacuum shelf life 21 days').length).toBeGreaterThan(1);
    expect(screen.getByText('KP-MU-HONG-PHUKET-2026.04-R1')).not.toBeNull();
  });

  it('exports JSON and Markdown scaffolds', async () => {
    const user = userEvent.setup();

    render(<DS01IntakeTab />);

    await user.clear(screen.getByLabelText('Working title'));
    await user.type(screen.getByLabelText('Working title'), 'Pandan Mango Sticky Rice');

    await user.click(screen.getByRole('button', { name: /ส่งออก JSON scaffold/i }));
    await user.click(screen.getByRole('button', { name: /ส่งออก Markdown scaffold/i }));

    expect(downloadTextFileMock).toHaveBeenCalledTimes(2);
    expect(downloadTextFileMock.mock.calls[0]?.[1]).toBe('pandan-mango-sticky-rice-ds01-intake.json');
    expect(downloadTextFileMock.mock.calls[0]?.[0]).toContain('PF-PANDAN-MANGO-STICKY-RICE');
    expect(downloadTextFileMock.mock.calls[1]?.[1]).toBe('pandan-mango-sticky-rice-ds01-intake.md');
    expect(downloadTextFileMock.mock.calls[1]?.[0]).toContain('# DS-01 Intake Scaffold: Pandan Mango Sticky Rice Draft Knowledge Package');
  });

  it('imports a text source file and applies suggested DS-01 fields', async () => {
    const user = userEvent.setup();

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        [
          'DS-01 Mu Hong Phuket',
          'Heritage menu with full dish assembly and Peranakan identity context',
          'Ingredient specification for pork belly, palm sugar, soy sauce, garlic, and black pepper',
          'Thermal path includes blanching, slow braise, and final reduction at controlled temperatures',
          'Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation',
          'Cloud kitchen assembly and dispatch model targets a 90-second serving lane',
        ].join('\n'),
      ], 'mu-hong.txt', { type: 'text/plain' }),
    );

    expect((await screen.findAllByDisplayValue('Mu Hong Phuket')).length).toBeGreaterThan(1);
    expect(screen.getByDisplayValue('Imported from mu-hong.txt')).not.toBeNull();
    expect(screen.getByText(/นำเข้า mu-hong.txt สำเร็จ/i)).not.toBeNull();
    expect(screen.getByText(/Imported Source Preview/i)).not.toBeNull();
    expect(screen.getByText(/suggested domain: menu_family/i)).not.toBeNull();
    expect(screen.getAllByText(/Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation/i).length).toBeGreaterThan(1);
  });

  it('parses pasted OCR or extracted text into a DS-01 scaffold', async () => {
    const user = userEvent.setup();

    render(<DS01IntakeTab />);

    await user.type(
      screen.getByLabelText('Paste OCR / extracted text'),
      [
        'DS-01 Mu Hong Phuket',
        'Heritage menu with full dish assembly and Peranakan identity context',
        'Cooling path | core <=4°C | within 90 min',
      ].join('\n'),
    );
    await user.click(screen.getByRole('button', { name: /ใช้ข้อความที่ paste/i }));

    expect((await screen.findAllByDisplayValue('Mu Hong Phuket')).length).toBeGreaterThan(1);
    expect(screen.getByDisplayValue('Imported from pasted source text')).not.toBeNull();
    expect(screen.getByText(/ใช้ข้อความที่ paste แล้วสร้าง DS-01 scaffold สำเร็จ/i)).not.toBeNull();
    expect(screen.getByText(/Imported Source Preview/i)).not.toBeNull();
  });

  it('shows detected source headings and matrix cues after importing a structured source', async () => {
    const user = userEvent.setup();

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        [
          'DS-01 Mu Hong Phuket',
          '1. Product Identity and Intended Market',
          '3. Process Flow and Thermal Path',
          'Slow braise | 85-90°C | 120-180 min | candidate',
          'Chilled vacuum pack | 2-4°C | 14-21 days | candidate',
        ].join('\n'),
      ], 'mu-hong-structured-matrix.txt', { type: 'text/plain' }),
    );

    expect(await screen.findByText(/Detected Source Signals/i)).not.toBeNull();
    expect(screen.getByText(/PK01 detected cues/i)).not.toBeNull();
    expect(screen.getByText(/PK02 detected cues/i)).not.toBeNull();
    expect(screen.getByText(/PK03 detected cues/i)).not.toBeNull();
    expect(screen.getAllByText('Product Identity and Intended Market').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Slow braise | 85-90°C | 120-180 min | candidate').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Chilled vacuum pack | 2-4°C | 14-21 days | candidate').length).toBeGreaterThan(0);
  });

  it('lets the user route detected cues back into form fields without copy-paste', async () => {
    const user = userEvent.setup();

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        [
          'DS-01 Mu Hong Phuket',
          '1. Product Identity and Intended Market',
          '0-20 sec: portion rice 150 g',
          'Packaging, Shelf-Life, and Cultural Context',
        ].join('\n'),
      ], 'mu-hong-actionable-cues.txt', { type: 'text/plain' }),
    );

    await user.clear(screen.getByLabelText('Risky claims'));
    await user.clear(screen.getByLabelText('Source highlights'));

    await user.click(screen.getByRole('button', { name: /add detected cue 0-20 sec: portion rice 150 g to risky claims/i }));
    await user.click(screen.getByRole('button', { name: /add detected cue Packaging, Shelf-Life, and Cultural Context to source highlights/i }));

    expect((screen.getByLabelText('Risky claims') as HTMLTextAreaElement).value).toBe('0-20 sec: portion rice 150 g');
    expect((screen.getByLabelText('Source highlights') as HTMLTextAreaElement).value).toBe('Packaging, Shelf-Life, and Cultural Context');
  });

  it('lets the user bulk-append a detected bucket into the target outline and risky claims', async () => {
    const user = userEvent.setup();

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        [
          'DS-01 Mu Hong Phuket',
          '3. Process Flow and Thermal Path',
          'Slow braise | 85-90°C | 120-180 min | candidate',
          'Chilled vacuum pack | 2-4°C | 14-21 days | candidate',
        ].join('\n'),
      ], 'mu-hong-bulk-cues.txt', { type: 'text/plain' }),
    );

    await user.clear(screen.getByLabelText('PK02 outline'));
    await user.clear(screen.getByLabelText('Risky claims'));

    await user.click(screen.getByRole('button', { name: /add PK02 cues to PK02 outline/i }));
    await user.click(screen.getByRole('button', { name: /add PK03 matrix rows to risky claims/i }));

    expect((screen.getByLabelText('PK02 outline') as HTMLTextAreaElement).value).toContain('Process Flow and Thermal Path');
    expect((screen.getByLabelText('PK02 outline') as HTMLTextAreaElement).value).toContain('Slow braise | 85-90°C | 120-180 min | candidate');
    expect((screen.getByLabelText('Risky claims') as HTMLTextAreaElement).value).toContain('Chilled vacuum pack | 2-4°C | 14-21 days | candidate');
  });

  it('lets the user apply detected cue mappings across all buckets at once', async () => {
    const user = userEvent.setup();

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        [
          'DS-01 Mu Hong Phuket',
          '1. Product Identity and Intended Market',
          '3. Process Flow and Thermal Path',
          'Packaging, Shelf-Life, and Cultural Context',
          'Slow braise | 85-90°C | 120-180 min | candidate',
          'Chilled vacuum pack | 2-4°C | 14-21 days | candidate',
        ].join('\n'),
      ], 'mu-hong-global-cues.txt', { type: 'text/plain' }),
    );

    await user.clear(screen.getByLabelText('Source highlights'));
    await user.clear(screen.getByLabelText('PK01 outline'));
    await user.clear(screen.getByLabelText('PK02 outline'));
    await user.clear(screen.getByLabelText('PK03 outline'));
    await user.clear(screen.getByLabelText('Risky claims'));

    await user.click(screen.getByRole('button', { name: /apply all detected cue mappings/i }));

    expect((screen.getByLabelText('Source highlights') as HTMLTextAreaElement).value).toContain('Product Identity and Intended Market');
    expect((screen.getByLabelText('Source highlights') as HTMLTextAreaElement).value).toContain('Chilled vacuum pack | 2-4°C | 14-21 days | candidate');
    expect((screen.getByLabelText('PK01 outline') as HTMLTextAreaElement).value).toContain('Product Identity and Intended Market');
    expect((screen.getByLabelText('PK02 outline') as HTMLTextAreaElement).value).toContain('Process Flow and Thermal Path');
    expect((screen.getByLabelText('PK02 outline') as HTMLTextAreaElement).value).toContain('Slow braise | 85-90°C | 120-180 min | candidate');
    expect((screen.getByLabelText('PK03 outline') as HTMLTextAreaElement).value).toContain('Packaging, Shelf-Life, and Cultural Context');
    expect((screen.getByLabelText('Risky claims') as HTMLTextAreaElement).value).toContain('Slow braise | 85-90°C | 120-180 min | candidate');
    expect((screen.getByLabelText('Risky claims') as HTMLTextAreaElement).value).toContain('Chilled vacuum pack | 2-4°C | 14-21 days | candidate');
  });

  it('lets the user restore parser-derived fields after manual edits', async () => {
    const user = userEvent.setup();

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        [
          'DS-01 Mu Hong Phuket',
          'Heritage menu with full dish assembly and Peranakan identity context',
          'Process Flow and Thermal Path',
          'Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation',
        ].join('\n'),
      ], 'mu-hong-restore.txt', { type: 'text/plain' }),
    );

    await user.clear(screen.getByLabelText('Source highlights'));
    await user.clear(screen.getByLabelText('Risky claims'));
    await user.click(screen.getByRole('button', { name: /restore parser scaffold fields/i }));

    expect((screen.getByLabelText('Source highlights') as HTMLTextAreaElement).value).toContain('Heritage menu with full dish assembly and Peranakan identity context');
    expect((screen.getByLabelText('Risky claims') as HTMLTextAreaElement).value).toContain('Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation');
    expect(screen.getByText(/คืนค่า source highlights/i)).not.toBeNull();
  });

  it('shows parser alignment status and restores a single edited field', async () => {
    const user = userEvent.setup();

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        [
          'DS-01 Mu Hong Phuket',
          'Heritage menu with full dish assembly and Peranakan identity context',
          'Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation',
        ].join('\n'),
      ], 'mu-hong-field-restore.txt', { type: 'text/plain' }),
    );

    expect(screen.getAllByText(/parser-aligned/i).length).toBeGreaterThan(0);

    await user.clear(screen.getByLabelText('Risky claims'));

    expect(screen.getAllByText(/edited vs parser/i).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: /restore risky claims from parser/i }));

    expect((screen.getByLabelText('Risky claims') as HTMLTextAreaElement).value).toContain('Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation');
  });

  it('summarizes edited parser fields and restores only the edited set', async () => {
    const user = userEvent.setup();

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        [
          'DS-01 Mu Hong Phuket',
          'Heritage menu with full dish assembly and Peranakan identity context',
          'Process Flow and Thermal Path',
          'Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation',
        ].join('\n'),
      ], 'mu-hong-summary-restore.txt', { type: 'text/plain' }),
    );

    await user.clear(screen.getByLabelText('Source highlights'));
    await user.clear(screen.getByLabelText('Risky claims'));

    expect(screen.getByText(/2 edited fields/i)).not.toBeNull();
    await user.click(screen.getByRole('button', { name: /restore edited parser fields/i }));

    expect((screen.getByLabelText('Source highlights') as HTMLTextAreaElement).value).toContain('Heritage menu with full dish assembly and Peranakan identity context');
    expect((screen.getByLabelText('Risky claims') as HTMLTextAreaElement).value).toContain('Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation');
  });

  it('lets the user jump from the parser summary to the edited field', async () => {
    const user = userEvent.setup();

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        [
          'DS-01 Mu Hong Phuket',
          'Heritage menu with full dish assembly and Peranakan identity context',
          'Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation',
        ].join('\n'),
      ], 'mu-hong-focus.txt', { type: 'text/plain' }),
    );

    await user.clear(screen.getByLabelText('Risky claims'));
    await user.click(screen.getByRole('button', { name: /focus risky claims field/i }));

    expect(document.activeElement).toBe(screen.getByLabelText('Risky claims'));
  });

  it('shows per-field diff preview and can append only parser-missing lines', async () => {
    const user = userEvent.setup();

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        [
          'DS-01 Mu Hong Phuket',
          'Heritage menu with full dish assembly and Peranakan identity context',
          'Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation',
        ].join('\n'),
      ], 'mu-hong-diff.txt', { type: 'text/plain' }),
    );

    await user.clear(screen.getByLabelText('Risky claims'));
    await user.type(screen.getByLabelText('Risky claims'), 'Manual reviewer note');

    expect(screen.getByText((content) => content.includes('current-only') && content.includes('parser-only'))).not.toBeNull();
    await user.click(screen.getByText(/Diff Preview/i));
    expect(screen.getAllByText('Manual reviewer note').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation/i).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: /append parser-only lines to risky claims/i }));

    expect((screen.getByLabelText('Risky claims') as HTMLTextAreaElement).value).toContain('Manual reviewer note');
    expect((screen.getByLabelText('Risky claims') as HTMLTextAreaElement).value).toContain('Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation');
  });

  it('shows PDF support in the source import guidance', () => {
    render(<DS01IntakeTab />);

    expect(screen.getByText(/นำเข้า DOCX \/ PDF \/ Image \/ TXT \/ Markdown/i)).not.toBeNull();
    expect(screen.getByText(/รองรับ `.docx`, `.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.txt`, และ `.md`/i)).not.toBeNull();
    expect(screen.getByText(/ถ้าเป็นไฟล์สแกนภาพล้วนหรือไฟล์ภาพระบบจะเข้า OCR recovery mode/i)).not.toBeNull();
    expect(screen.getByText(/embedded OCR ถ้าระบบเปิด recovery mode ให้/i)).not.toBeNull();
    expect(screen.getByText(/surface detected headings และ matrix rows ให้ตรวจใน preview/i)).not.toBeNull();
    expect(screen.getByText(/ไม่ต้องคัดลอกมือ/i)).not.toBeNull();
    expect(screen.getByText(/สำหรับ scanned PDF, image source, หรือ source ที่ extract ภายนอกแล้ว/i)).not.toBeNull();
  });

  it('shows a low-confidence badge when PDF extraction quality looks sparse', async () => {
    const user = userEvent.setup();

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

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        new Uint8Array([0x25, 0x50, 0x44, 0x46]),
      ], 'mu-hong-sparse.pdf', { type: 'application/pdf' }),
    );

    expect(await screen.findByText(/pdf extraction: low confidence/i)).not.toBeNull();
    expect(screen.getByText(/extraction confidence ต่ำ/i)).not.toBeNull();
    expect(screen.getByText(/PDF text layer ค่อนข้างบางกว่าที่คาด/i)).not.toBeNull();
  });

  it('guides scanned PDFs into OCR recovery mode and preserves file context after pasted OCR', async () => {
    const user = userEvent.setup();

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

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        new Uint8Array([0x25, 0x50, 0x44, 0x46]),
      ], 'mu-hong-scan.pdf', { type: 'application/pdf' }),
    );

    expect(await screen.findByText(/นำเข้า mu-hong-scan.pdf ได้ แต่ไม่พบ text layer/i)).not.toBeNull();
    expect(screen.getByText(/^OCR Recovery Mode$/i)).not.toBeNull();
    expect(screen.getByText(/ocr recovery required/i)).not.toBeNull();
    expect(screen.getByText(/mu-hong-scan\.pdf \| PDF \| 0 paragraphs extracted/i)).not.toBeNull();
    expect((screen.getByRole('button', { name: /ส่งออก JSON scaffold/i }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: /ส่งเข้า Local AI Agents queue/i }) as HTMLButtonElement).disabled).toBe(true);

    await user.type(
      screen.getByLabelText('Paste OCR / extracted text'),
      [
        'DS-01 Mu Hong Phuket',
        'Heritage menu with full dish assembly and Peranakan identity context',
        'Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation',
      ].join('\n'),
    );
    await user.click(screen.getByRole('button', { name: /ใช้ข้อความที่ paste/i }));

    expect(await screen.findByDisplayValue('Imported from mu-hong-scan.pdf via pasted OCR text')).not.toBeNull();
    expect(screen.getByText(/ใช้ OCR text จาก mu-hong-scan.pdf แล้วสร้าง DS-01 scaffold สำเร็จ/i)).not.toBeNull();
    expect(screen.getByText(/pdf extraction: manual review/i)).not.toBeNull();
    expect(screen.getByText(/Parser scaffold รอบนี้สร้างจาก pasted OCR text/i)).not.toBeNull();
    expect((screen.getByRole('button', { name: /ส่งออก JSON scaffold/i }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole('button', { name: /ส่งเข้า Local AI Agents queue/i }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('can run embedded OCR for scanned PDFs before applying the parser scaffold', async () => {
    const user = userEvent.setup();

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
    runDs01EmbeddedPdfOcrMock.mockResolvedValue({
      text: [
        'DS-01 Mu Hong Phuket',
        'Heritage menu with full dish assembly and Peranakan identity context',
        'Vacuum shelf life 21 days at 2-4C remains a candidate claim pending validation',
      ].join('\n'),
      pageCount: 2,
      averageConfidence: 81.4,
      warnings: ['Embedded OCR confidence อยู่ในระดับ review ควรตรวจสะกดและตัวเลขสำคัญเทียบต้นฉบับ'],
    });

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        new Uint8Array([0x25, 0x50, 0x44, 0x46]),
      ], 'mu-hong-embedded-ocr.pdf', { type: 'application/pdf' }),
    );

    await user.click(screen.getByRole('button', { name: /run embedded OCR/i }));

    expect(runDs01EmbeddedPdfOcrMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'mu-hong-embedded-ocr.pdf' }),
      expect.objectContaining({
        onProgress: expect.any(Function),
        signal: expect.any(Object),
      }),
    );
    expect(await screen.findByText(/Embedded OCR extracted text from 2 pages with average confidence 81.4%/i)).not.toBeNull();
    expect(screen.getByText(/Embedded OCR warnings/i)).not.toBeNull();
    expect((screen.getByLabelText('Paste OCR / extracted text') as HTMLTextAreaElement).value).toContain('DS-01 Mu Hong Phuket');
    expect((screen.getByRole('button', { name: /ส่งออก JSON scaffold/i }) as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: /ใช้ข้อความที่ paste/i }));

    expect(await screen.findByDisplayValue('Imported from mu-hong-embedded-ocr.pdf via embedded OCR text')).not.toBeNull();
    expect(screen.getByText(/ใช้ embedded OCR text จาก mu-hong-embedded-ocr.pdf แล้วสร้าง DS-01 scaffold สำเร็จ/i)).not.toBeNull();
    expect(screen.getByText(/Parser scaffold รอบนี้สร้างจาก embedded OCR/i)).not.toBeNull();
    expect((screen.getByRole('button', { name: /ส่งออก JSON scaffold/i }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('guides image uploads into OCR recovery mode and can apply embedded OCR output', async () => {
    const user = userEvent.setup();

    runDs01EmbeddedPdfOcrMock.mockResolvedValue({
      text: [
        'DS-01 Massaman Curry',
        'Menu photo source with garnish, sauce, and assembly context',
        'Hot hold window 60C while plating remains a candidate operating note',
      ].join('\n'),
      pageCount: 1,
      averageConfidence: 78.2,
      warnings: [],
    });

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
      ], 'massaman-photo.png', { type: 'image/png' }),
    );

    expect(await screen.findByText(/นำเข้า massaman-photo.png ได้ ระบบเปิด OCR recovery mode สำหรับ image source/i)).not.toBeNull();
    expect(screen.getByText(/^OCR Recovery Mode$/i)).not.toBeNull();
    expect(screen.getByText(/massaman-photo\.png \| IMAGE \| 0 paragraphs extracted/i)).not.toBeNull();
    expect((screen.getByRole('button', { name: /ส่งออก JSON scaffold/i }) as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: /run embedded OCR/i }));

    expect(runDs01EmbeddedPdfOcrMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'massaman-photo.png' }),
      expect.objectContaining({
        onProgress: expect.any(Function),
        signal: expect.any(Object),
      }),
    );
    expect(await screen.findByText(/Embedded OCR extracted text from 1 pages with average confidence 78.2%/i)).not.toBeNull();
    expect((screen.getByLabelText('Paste OCR / extracted text') as HTMLTextAreaElement).value).toContain('DS-01 Massaman Curry');
    expect((screen.getByRole('button', { name: /ส่งออก JSON scaffold/i }) as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: /ใช้ข้อความที่ paste/i }));

    expect(await screen.findByDisplayValue('Imported from massaman-photo.png via embedded OCR text')).not.toBeNull();
    expect(screen.getByText(/ใช้ embedded OCR text จาก massaman-photo.png แล้วสร้าง DS-01 scaffold สำเร็จ/i)).not.toBeNull();
    expect(screen.getByText(/Parser scaffold รอบนี้สร้างจาก embedded OCR/i)).not.toBeNull();
    expect((screen.getByRole('button', { name: /ส่งออก JSON scaffold/i }) as HTMLButtonElement).disabled).toBe(false);

    await user.click(screen.getByRole('button', { name: /ส่งเข้า Local AI Agents queue/i }));

    const seededState = loadAgentControlPlaneState();
    const packageArtifact = seededState.artifacts.find((artifact) => artifact.artifactType === 'knowledge_package_candidate');
    expect(packageArtifact?.payloadSummary).toContain('embedded OCR 78.2%');
    expect(packageArtifact?.artifactPayload).toMatchObject({
      source_provenance: {
        sourceFileName: 'massaman-photo.png',
        sourceType: 'image',
        ocrMethod: 'embedded_ocr',
        ocrAverageConfidence: 78.2,
      },
    });
  });

  it('can cancel embedded OCR and keep the scanned pdf in recovery mode for retry', async () => {
    const user = userEvent.setup();
    let observedSignal: AbortSignal | null = null;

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
    runDs01EmbeddedPdfOcrMock.mockImplementation((_file: File, options?: { signal?: AbortSignal }) => {
      observedSignal = options?.signal ?? null;

      return new Promise((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () => {
          reject(new Error('ยกเลิก embedded OCR แล้ว'));
        }, { once: true });
      });
    });

    render(<DS01IntakeTab />);

    await user.upload(
      screen.getByTestId('ds01-source-file-input'),
      new File([
        new Uint8Array([0x25, 0x50, 0x44, 0x46]),
      ], 'mu-hong-cancel-ocr.pdf', { type: 'application/pdf' }),
    );

    await user.click(screen.getByRole('button', { name: /run embedded OCR/i }));

    expect(observedSignal?.aborted).toBe(false);
    expect(await screen.findByRole('button', { name: /cancel embedded OCR/i })).not.toBeNull();
    expect((screen.getByRole('button', { name: /ใช้ข้อความที่ paste/i }) as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: /cancel embedded OCR/i }));

    expect(observedSignal?.aborted).toBe(true);
    expect(await screen.findByText(/ยกเลิก embedded OCR แล้ว คุณสามารถ paste ข้อความเองหรือกด run embedded OCR ใหม่ได้/i)).not.toBeNull();
    expect(screen.getByRole('button', { name: /run embedded OCR/i })).not.toBeNull();
    expect((screen.getByRole('button', { name: /ใช้ข้อความที่ paste/i }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole('button', { name: /ส่งออก JSON scaffold/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('seeds the local AI agent queue with DS-01 package and document artifacts', async () => {
    const user = userEvent.setup();
    const setActiveTab = vi.fn();

    render(<DS01IntakeTab setActiveTab={setActiveTab} />);

    await user.clear(screen.getByLabelText('Working title'));
    await user.type(screen.getByLabelText('Working title'), 'Mu Hong Phuket');
    await user.click(screen.getByRole('button', { name: /ส่งเข้า Local AI Agents queue/i }));

    expect(screen.getByText(/ส่ง scaffold เข้า Local AI Agents queue แล้ว/i)).not.toBeNull();
    await user.click(screen.getByRole('button', { name: /เปิด local workflow .* ใน AI Agents/i }));

    const seededState = loadAgentControlPlaneState();
    expect(seededState.workflows[0]).toMatchObject({
      workflowType: 'prompt_package_intake',
      workflowStatus: 'awaiting_review',
    });
    expect(seededState.artifacts.filter((artifact) => artifact.artifactType === 'knowledge_package_candidate')).toHaveLength(1);
    expect(seededState.artifacts.filter((artifact) => artifact.artifactType === 'document_draft')).toHaveLength(3);
    expect(seededState.artifacts.find((artifact) => artifact.artifactType === 'document_draft')?.title).toContain('PK01');
    expect(setActiveTab).toHaveBeenCalledWith('ai_agents');
    expect(loadPendingAgentControlPlaneWorkflowJump()).toEqual({
      scope: 'local',
      workflowCode: seededState.workflows[0]?.workflowCode,
    });
  });

  it('seeds the live AI agent queue when a governance Supabase session is available', async () => {
    const user = userEvent.setup();
    const setActiveTab = vi.fn();

    loadAgentControlPlaneBackendSnapshotMock.mockResolvedValue({
      mode: 'supabase-ready',
      sourceLabel: 'Supabase live control plane',
      detail: 'ready',
      actor: 'curator@thai-curry.local',
      liveClaims: normalizeAppAccessClaims({
        roles: ['knowledge_curator'],
        workspaceAudiences: ['central'],
      }),
      liveWorkflowCount: 2,
      liveArtifactCount: 4,
      configured: true,
    });
    seedDs01IntakeLiveWorkflowMock.mockResolvedValue({
      ok: true,
      workflowId: 'workflow-live-123',
      workflowCode: 'AWF-LIVE-TEST-123',
      artifactCount: 4,
      packageArtifactId: 'artifact-1',
      documentArtifactIds: ['artifact-2', 'artifact-3', 'artifact-4'],
      handoffId: 'handoff-1',
      message: 'Seeded live DS-01 workflow AWF-LIVE-TEST-123 with 4 artifacts awaiting review',
    });

    render(<DS01IntakeTab setActiveTab={setActiveTab} />);

    await user.clear(screen.getByLabelText('Working title'));
    await user.type(screen.getByLabelText('Working title'), 'Mu Hong Phuket');
    await user.click(screen.getByRole('button', { name: /ส่งเข้า Live AI Agents queue/i }));
    await user.click(await screen.findByRole('button', { name: /เปิด live workflow AWF-LIVE-TEST-123 ใน AI Agents/i }));

    expect(loadAgentControlPlaneBackendSnapshotMock).toHaveBeenCalledTimes(1);
    expect(seedDs01IntakeLiveWorkflowMock).toHaveBeenCalledWith({
      input: expect.objectContaining({
        bundle: expect.objectContaining({
          packageVersion: 'KP-MU-HONG-PHUKET-2026.04-R1',
        }),
        siteCode: 'BKK-HQ-01',
        runtimeKey: 'ds01-intake-live',
        sourceFileName: null,
      }),
    });
    expect(await screen.findByText(/Seeded live DS-01 workflow AWF-LIVE-TEST-123/i)).not.toBeNull();
    expect(setActiveTab).toHaveBeenCalledWith('ai_agents');
    expect(loadPendingAgentControlPlaneWorkflowJump()).toEqual({
      scope: 'live',
      workflowCode: 'AWF-LIVE-TEST-123',
    });
  });
});