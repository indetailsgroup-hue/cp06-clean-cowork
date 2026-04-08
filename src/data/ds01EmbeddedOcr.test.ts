import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getDocumentMock = vi.fn();
const createWorkerMock = vi.fn();
const drawImageMock = vi.fn();

vi.mock('pdfjs-dist/build/pdf.mjs', () => ({
  getDocument: (...args: unknown[]) => getDocumentMock(...args),
  GlobalWorkerOptions: {
    workerSrc: '',
  },
}));

vi.mock('pdfjs-dist/build/pdf.worker.mjs?url', () => ({
  default: '/mock-pdf-worker.mjs',
}));

vi.mock('tesseract.js', () => ({
  createWorker: (...args: unknown[]) => createWorkerMock(...args),
}));

import { runDs01EmbeddedPdfOcr } from './ds01EmbeddedOcr';

type TestPageResult = {
  text: string;
  confidence?: number;
};

function configureEmbeddedOcrRun(pageResults: TestPageResult[], options?: { pageScaleAssertion?: number }) {
  const pageCleanupMocks = pageResults.map(() => vi.fn());
  const renderTaskMocks = pageResults.map(() => vi.fn().mockResolvedValue(undefined));
  const getViewportMocks = pageResults.map(() => vi.fn(({ scale }: { scale: number }) => {
    if (typeof options?.pageScaleAssertion === 'number') {
      expect(scale).toBe(options.pageScaleAssertion);
    }

    return {
      width: 320 * scale,
      height: 480 * scale,
    };
  }));
  const documentCleanupMock = vi.fn();
  const documentDestroyMock = vi.fn().mockResolvedValue(undefined);
  const loadingTaskDestroyMock = vi.fn().mockResolvedValue(undefined);
  const recognizeMock = vi.fn(async () => {
    const result = pageResults[recognizeMock.mock.calls.length - 1];

    return {
      data: {
        text: result?.text ?? '',
        confidence: result?.confidence,
      },
    };
  });
  const terminateMock = vi.fn().mockResolvedValue(undefined);

  createWorkerMock.mockResolvedValue({
    recognize: recognizeMock,
    terminate: terminateMock,
  });

  getDocumentMock.mockReturnValue({
    promise: Promise.resolve({
      numPages: pageResults.length,
      async getPage(pageNumber: number) {
        const pageIndex = pageNumber - 1;

        return {
          getViewport: getViewportMocks[pageIndex],
          render: () => ({
            promise: renderTaskMocks[pageIndex](),
          }),
          cleanup: pageCleanupMocks[pageIndex],
        };
      },
      cleanup: documentCleanupMock,
      destroy: documentDestroyMock,
    }),
    destroy: loadingTaskDestroyMock,
  });

  return {
    pageCleanupMocks,
    renderTaskMocks,
    getViewportMocks,
    documentCleanupMock,
    documentDestroyMock,
    loadingTaskDestroyMock,
    recognizeMock,
    terminateMock,
  };
}

describe('ds01EmbeddedOcr', () => {
  beforeEach(() => {
    getDocumentMock.mockReset();
    createWorkerMock.mockReset();
    drawImageMock.mockReset();
    const getContextMock = ((contextId: string) => {
      if (contextId !== '2d') {
        return null;
      }

      return { drawImage: drawImageMock } as unknown as CanvasRenderingContext2D;
    }) as typeof HTMLCanvasElement.prototype.getContext;

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(getContextMock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('aggregates OCR text, forwards options, and emits review warnings for sparse multi-page scans', async () => {
    const progressEvents: Array<{ phase: string; progress: number; pageNumber: number; pageCount: number; message: string }> = [];
    const testRun = configureEmbeddedOcrRun(
      [
        { text: 'DS-01 Mu Hong Phuket', confidence: 81 },
        { text: '', confidence: 70 },
        { text: 'Heritage menu with full dish assembly', confidence: 65 },
        { text: 'Slow braise 85-90C 120-180 min', confidence: 68 },
        { text: '', confidence: 62 },
        { text: 'Vacuum shelf life 21 days at 2-4C', confidence: 66 },
      ],
      { pageScaleAssertion: 2.25 },
    );

    const result = await runDs01EmbeddedPdfOcr(
      new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'mu-hong-scan.pdf', { type: 'application/pdf' }),
      {
        languages: ['tha', 'eng'],
        scale: 2.25,
        onProgress: (progress) => {
          progressEvents.push(progress);
        },
      },
    );

    expect(createWorkerMock).toHaveBeenCalledWith(
      ['tha', 'eng'],
      1,
      expect.objectContaining({
        logger: expect.any(Function),
        errorHandler: expect.any(Function),
      }),
    );
    expect(getDocumentMock).toHaveBeenCalledWith({
      data: expect.any(Uint8Array),
    });
    expect(testRun.recognizeMock).toHaveBeenCalledTimes(6);
    expect(result).toEqual({
      text: [
        'DS-01 Mu Hong Phuket',
        'Heritage menu with full dish assembly',
        'Slow braise 85-90C 120-180 min',
        'Vacuum shelf life 21 days at 2-4C',
      ].join('\n\n'),
      pageCount: 6,
      averageConfidence: 68.7,
      warnings: [
        'Embedded OCR ประมวลผลหลายหน้า ควรตรวจว่าข้อความครบถ้วนก่อนใช้ scaffold',
        'Embedded OCR ไม่พบข้อความชัดเจนใน 2 หน้า ควรตรวจภาพสแกนต้นฉบับเพิ่ม',
        'Embedded OCR confidence อยู่ในระดับ review ควรตรวจสะกดและตัวเลขสำคัญเทียบต้นฉบับ',
      ],
    });
    expect(progressEvents[0]).toMatchObject({
      phase: 'preparing_pages',
      progress: 0,
      pageNumber: 1,
      pageCount: 6,
    });
    expect(progressEvents.at(-1)).toMatchObject({
      phase: 'recognizing_text',
      progress: 1,
      pageNumber: 6,
      pageCount: 6,
      message: 'ocr complete for 6 pages',
    });
    expect(testRun.pageCleanupMocks.every((cleanupMock) => cleanupMock.mock.calls.length === 1)).toBe(true);
    expect(testRun.documentCleanupMock).toHaveBeenCalledTimes(1);
    expect(testRun.documentDestroyMock).toHaveBeenCalledTimes(1);
    expect(testRun.loadingTaskDestroyMock).toHaveBeenCalledTimes(1);
    expect(testRun.terminateMock).toHaveBeenCalledTimes(1);
  });

  it('fails when OCR cannot recover any usable text and still cleans up worker and pdf resources', async () => {
    const testRun = configureEmbeddedOcrRun([
      { text: '', confidence: 77 },
      { text: '   ', confidence: 74 },
    ]);

    await expect(runDs01EmbeddedPdfOcr(
      new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'blank-scan.pdf', { type: 'application/pdf' }),
    )).rejects.toThrow('Embedded OCR ไม่พบข้อความที่ใช้สร้าง DS-01 scaffold ได้');

    expect(testRun.recognizeMock).toHaveBeenCalledTimes(2);
    expect(testRun.pageCleanupMocks.every((cleanupMock) => cleanupMock.mock.calls.length === 1)).toBe(true);
    expect(testRun.documentCleanupMock).toHaveBeenCalledTimes(1);
    expect(testRun.documentDestroyMock).toHaveBeenCalledTimes(1);
    expect(testRun.loadingTaskDestroyMock).toHaveBeenCalledTimes(1);
    expect(testRun.terminateMock).toHaveBeenCalledTimes(1);
  });

  it('supports aborting an in-flight OCR run and still cleans up worker and pdf resources', async () => {
    const pageCleanupMock = vi.fn();
    const documentCleanupMock = vi.fn();
    const documentDestroyMock = vi.fn().mockResolvedValue(undefined);
    const loadingTaskDestroyMock = vi.fn().mockResolvedValue(undefined);
    let rejectRecognize: ((error: unknown) => void) | null = null;
    const recognizeMock = vi.fn(() => new Promise((_resolve, reject) => {
      rejectRecognize = reject;
    }));
    const terminateMock = vi.fn().mockImplementation(async () => {
      rejectRecognize?.(new Error('worker terminated'));
    });

    createWorkerMock.mockResolvedValue({
      recognize: recognizeMock,
      terminate: terminateMock,
    });
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        async getPage() {
          return {
            getViewport: () => ({ width: 320, height: 480 }),
            render: () => ({
              promise: Promise.resolve(),
            }),
            cleanup: pageCleanupMock,
          };
        },
        cleanup: documentCleanupMock,
        destroy: documentDestroyMock,
      }),
      destroy: loadingTaskDestroyMock,
    });

    const abortController = new AbortController();
    const promise = runDs01EmbeddedPdfOcr(
      new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'cancelled-scan.pdf', { type: 'application/pdf' }),
      {
        signal: abortController.signal,
      },
    );

    await vi.waitFor(() => {
      expect(recognizeMock).toHaveBeenCalledTimes(1);
    });
    abortController.abort();

    await expect(promise).rejects.toThrow('ยกเลิก embedded OCR แล้ว');

    expect(terminateMock).toHaveBeenCalledTimes(1);
    expect(pageCleanupMock).toHaveBeenCalledTimes(1);
    expect(documentCleanupMock).toHaveBeenCalledTimes(1);
    expect(documentDestroyMock).toHaveBeenCalledTimes(1);
    expect(loadingTaskDestroyMock).toHaveBeenCalledTimes(1);
  });

  it('runs embedded OCR directly on image sources without loading pdf.js', async () => {
    const closeMock = vi.fn();
    const recognizeMock = vi.fn().mockResolvedValue({
      data: {
        text: 'DS-01 Massaman Curry\nHot hold 60C candidate',
        confidence: 69.4,
      },
    });
    const terminateMock = vi.fn().mockResolvedValue(undefined);
    const progressEvents: Array<{ phase: string; progress: number; pageNumber: number; pageCount: number; message: string }> = [];

    createWorkerMock.mockResolvedValue({
      recognize: recognizeMock,
      terminate: terminateMock,
    });
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({
      width: 240,
      height: 160,
      close: closeMock,
    }));

    const result = await runDs01EmbeddedPdfOcr(
      new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'massaman-photo.png', { type: 'image/png' }),
      {
        scale: 2,
        onProgress: (progress) => {
          progressEvents.push(progress);
        },
      },
    );

    expect(getDocumentMock).not.toHaveBeenCalled();
    expect(globalThis.createImageBitmap).toHaveBeenCalledWith(expect.objectContaining({ name: 'massaman-photo.png' }));
    expect(drawImageMock).toHaveBeenCalledTimes(1);
    expect(recognizeMock).toHaveBeenCalledTimes(1);
    expect(progressEvents[0]).toMatchObject({
      phase: 'preparing_pages',
      progress: 0,
      pageNumber: 1,
      pageCount: 1,
      message: 'rendering image source',
    });
    expect(progressEvents.at(-1)).toMatchObject({
      phase: 'recognizing_text',
      progress: 1,
      pageNumber: 1,
      pageCount: 1,
      message: 'ocr complete for image source',
    });
    expect(result).toEqual({
      text: 'DS-01 Massaman Curry\nHot hold 60C candidate',
      pageCount: 1,
      averageConfidence: 69.4,
      warnings: ['Embedded OCR confidence อยู่ในระดับ review ควรตรวจสะกดและตัวเลขสำคัญเทียบต้นฉบับ'],
    });
    expect(closeMock).toHaveBeenCalledTimes(1);
    expect(terminateMock).toHaveBeenCalledTimes(1);
  });
});