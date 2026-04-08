type TesseractLoggerMessage = {
  status?: string;
  progress?: number;
};

type TesseractRecognizeResult = {
  data: {
    text: string;
    confidence?: number;
  };
};

type TesseractWorkerLike = {
  recognize: (image: HTMLCanvasElement) => Promise<TesseractRecognizeResult>;
  terminate: () => Promise<void>;
};

type ImageBitmapLike = {
  width: number;
  height: number;
  close?: () => void;
};

type TesseractModuleLike = {
  createWorker: (
    langs?: string | string[],
    oem?: number,
    options?: {
      logger?: (message: TesseractLoggerMessage) => void;
      errorHandler?: (error: unknown) => void;
    },
  ) => Promise<TesseractWorkerLike>;
};

type PdfJsViewportLike = {
  width: number;
  height: number;
};

type PdfJsRenderTaskLike = {
  promise: Promise<void>;
};

type PdfJsPageProxyLike = {
  getViewport: (options: { scale: number }) => PdfJsViewportLike;
  render: (options: { canvasContext: CanvasRenderingContext2D; viewport: PdfJsViewportLike }) => PdfJsRenderTaskLike;
  cleanup?: () => void;
};

type PdfJsDocumentLike = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfJsPageProxyLike>;
  cleanup?: () => void;
  destroy?: () => void | Promise<void>;
};

type PdfJsLoadingTaskLike = {
  promise: Promise<PdfJsDocumentLike>;
  destroy?: () => void | Promise<void>;
};

type PdfJsLikeModule = {
  getDocument: (input: { data: Uint8Array }) => PdfJsLoadingTaskLike;
  GlobalWorkerOptions: {
    workerSrc: string;
  };
};

type PdfJsDependencyBundle = {
  pdfjs: PdfJsLikeModule;
  workerUrl: string;
};

export type Ds01EmbeddedOcrProgress = {
  phase: 'preparing_pages' | 'recognizing_text';
  progress: number;
  pageNumber: number;
  pageCount: number;
  message: string;
};

export type Ds01EmbeddedOcrResult = {
  text: string;
  pageCount: number;
  averageConfidence: number | null;
  warnings: string[];
};

type Ds01EmbeddedOcrOptions = {
  languages?: string[];
  scale?: number;
  onProgress?: (progress: Ds01EmbeddedOcrProgress) => void;
  signal?: AbortSignal;
};

export const ds01EmbeddedOcrAbortErrorMessage = 'ยกเลิก embedded OCR แล้ว';

let pdfJsDependencyPromise: Promise<PdfJsDependencyBundle> | null = null;
let tesseractDependencyPromise: Promise<TesseractModuleLike> | null = null;

function takeUnique(items: string[], limit: number): string[] {
  const unique: string[] = [];

  for (const item of items.map((value) => value.trim()).filter((value) => value.length > 0)) {
    if (!unique.includes(item)) {
      unique.push(item);
    }

    if (unique.length >= limit) {
      break;
    }
  }

  return unique;
}

function normalizeOcrText(value: string): string {
  return value
    .replace(/\u0000/g, ' ')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function createEmbeddedOcrAbortError(): Error {
  return new Error(ds01EmbeddedOcrAbortErrorMessage);
}

function throwIfEmbeddedOcrAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createEmbeddedOcrAbortError();
  }
}

async function loadPdfJsDependencies(): Promise<PdfJsDependencyBundle> {
  if (pdfJsDependencyPromise) {
    return pdfJsDependencyPromise;
  }

  pdfJsDependencyPromise = Promise.all([
    import('pdfjs-dist/build/pdf.mjs'),
    import('pdfjs-dist/build/pdf.worker.mjs?url'),
  ]).then(([pdfjsModule, workerUrlModule]) => ({
    pdfjs: pdfjsModule as unknown as PdfJsLikeModule,
    workerUrl: (workerUrlModule as { default: string }).default,
  }));

  return pdfJsDependencyPromise;
}

async function loadTesseractDependencies(): Promise<TesseractModuleLike> {
  if (tesseractDependencyPromise) {
    return tesseractDependencyPromise;
  }

  tesseractDependencyPromise = import('tesseract.js').then((module) => module as unknown as TesseractModuleLike);
  return tesseractDependencyPromise;
}

function createRenderCanvas(viewport: PdfJsViewportLike): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
  if (typeof document === 'undefined') {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับ embedded OCR runtime');
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  const context = canvas.getContext('2d');

  if (!context) {
    throw new Error('ไม่สามารถสร้าง canvas สำหรับ embedded OCR ได้');
  }

  return { canvas, context };
}

function isPdfFileForEmbeddedOcr(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

function isImageFileForEmbeddedOcr(file: File): boolean {
  return /^image\/(png|jpeg|webp)$/i.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);
}

async function renderImageFileToCanvas(
  file: File,
  scale: number,
  signal?: AbortSignal,
): Promise<{ canvas: HTMLCanvasElement; release: () => void }> {
  throwIfEmbeddedOcrAborted(signal);

  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file) as ImageBitmapLike;
    throwIfEmbeddedOcrAborted(signal);
    const { canvas, context } = createRenderCanvas({
      width: Math.max(1, bitmap.width * scale),
      height: Math.max(1, bitmap.height * scale),
    });

    context.drawImage(bitmap as unknown as CanvasImageSource, 0, 0, canvas.width, canvas.height);

    return {
      canvas,
      release: () => {
        bitmap.close?.();
        canvas.width = 1;
        canvas.height = 1;
      },
    };
  }

  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับ embedded OCR สำหรับไฟล์ภาพ');
  }

  const objectUrl = URL.createObjectURL(file);

  try {
    const imageElement = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = document.createElement('img');
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('ไม่สามารถโหลดไฟล์ภาพสำหรับ embedded OCR ได้'));
      image.src = objectUrl;
    });
    throwIfEmbeddedOcrAborted(signal);
    const { canvas, context } = createRenderCanvas({
      width: Math.max(1, imageElement.naturalWidth * scale),
      height: Math.max(1, imageElement.naturalHeight * scale),
    });

    context.drawImage(imageElement, 0, 0, canvas.width, canvas.height);

    return {
      canvas,
      release: () => {
        canvas.width = 1;
        canvas.height = 1;
      },
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function runDs01EmbeddedPdfOcr(
  file: File,
  options: Ds01EmbeddedOcrOptions = {},
): Promise<Ds01EmbeddedOcrResult> {
  const pageScale = options.scale ?? 1.75;
  const languages = options.languages ?? ['eng', 'tha'];
  const isPdfSource = isPdfFileForEmbeddedOcr(file);
  const isImageSource = isImageFileForEmbeddedOcr(file);

  if (!isPdfSource && !isImageSource) {
    throw new Error('embedded OCR รองรับเฉพาะ PDF, PNG, JPG, JPEG, และ WEBP ในรอบนี้');
  }

  throwIfEmbeddedOcrAborted(options.signal);
  const { createWorker } = await loadTesseractDependencies();
  throwIfEmbeddedOcrAborted(options.signal);
  let worker: TesseractWorkerLike | null = null;
  let workerTerminatePromise: Promise<void> | null = null;

  const terminateWorker = () => {
    if (!worker) {
      return Promise.resolve();
    }

    if (!workerTerminatePromise) {
      workerTerminatePromise = worker.terminate().catch(() => undefined);
    }

    return workerTerminatePromise;
  };

  const handleAbort = () => {
    void terminateWorker();
  };

  options.signal?.addEventListener('abort', handleAbort, { once: true });

  try {
    worker = await createWorker(languages, 1, {
      logger: (message) => {
        if (options.signal?.aborted || typeof message.progress !== 'number' || options.onProgress === undefined) {
          return;
        }

        options.onProgress({
          phase: 'recognizing_text',
          progress: message.progress,
          pageNumber: 0,
          pageCount: 0,
          message: typeof message.status === 'string' ? message.status : 'recognizing text',
        });
      },
      errorHandler: () => {
        // Surface the actual OCR failure through the rejected promise path.
      },
    });
    throwIfEmbeddedOcrAborted(options.signal);

    if (isImageSource) {
      options.onProgress?.({
        phase: 'preparing_pages',
        progress: 0,
        pageNumber: 1,
        pageCount: 1,
        message: 'rendering image source',
      });

      const renderedImage = await renderImageFileToCanvas(file, pageScale, options.signal);

      try {
        options.onProgress?.({
          phase: 'recognizing_text',
          progress: 0,
          pageNumber: 1,
          pageCount: 1,
          message: 'ocr image source',
        });

        let result: TesseractRecognizeResult;

        try {
          result = await worker.recognize(renderedImage.canvas);
        } catch (error) {
          if (options.signal?.aborted) {
            throw createEmbeddedOcrAbortError();
          }

          throw error;
        }

        throwIfEmbeddedOcrAborted(options.signal);
        const combinedText = normalizeOcrText(result.data.text);
        if (combinedText.length === 0) {
          throw new Error('Embedded OCR ไม่พบข้อความที่ใช้สร้าง DS-01 scaffold ได้');
        }

        const averageConfidence = typeof result.data.confidence === 'number'
          ? Math.round(result.data.confidence * 10) / 10
          : null;
        const warnings: string[] = [];

        if (averageConfidence !== null && averageConfidence < 72) {
          warnings.push('Embedded OCR confidence อยู่ในระดับ review ควรตรวจสะกดและตัวเลขสำคัญเทียบต้นฉบับ');
        }

        options.onProgress?.({
          phase: 'recognizing_text',
          progress: 1,
          pageNumber: 1,
          pageCount: 1,
          message: 'ocr complete for image source',
        });

        return {
          text: combinedText,
          pageCount: 1,
          averageConfidence,
          warnings: takeUnique(warnings, 3),
        };
      } finally {
        renderedImage.release();
        await terminateWorker();
      }
    }

    const { pdfjs, workerUrl } = await loadPdfJsDependencies();
    throwIfEmbeddedOcrAborted(options.signal);

    if (!pdfjs.GlobalWorkerOptions.workerSrc) {
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    }

    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    let document: PdfJsDocumentLike | null = null;

    try {
      document = await loadingTask.promise;
      throwIfEmbeddedOcrAborted(options.signal);
      const pageCount = document.numPages;
      if (pageCount === 0) {
        throw new Error('PDF นี้ไม่มีหน้าที่ใช้รัน embedded OCR ได้');
      }

      const pageTexts: string[] = [];
      const confidences: number[] = [];
      let emptyPageCount = 0;

      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        throwIfEmbeddedOcrAborted(options.signal);
        options.onProgress?.({
          phase: 'preparing_pages',
          progress: (pageNumber - 1) / pageCount,
          pageNumber,
          pageCount,
          message: `rendering page ${pageNumber} of ${pageCount}`,
        });

        const page = await document.getPage(pageNumber);
        const viewport = page.getViewport({ scale: pageScale });
        const { canvas, context } = createRenderCanvas(viewport);

        try {
          await page.render({ canvasContext: context, viewport }).promise;
          throwIfEmbeddedOcrAborted(options.signal);
          options.onProgress?.({
            phase: 'recognizing_text',
            progress: (pageNumber - 1) / pageCount,
            pageNumber,
            pageCount,
            message: `ocr page ${pageNumber} of ${pageCount}`,
          });

          let result: TesseractRecognizeResult;

          try {
            result = await worker.recognize(canvas);
          } catch (error) {
            if (options.signal?.aborted) {
              throw createEmbeddedOcrAbortError();
            }

            throw error;
          }

          throwIfEmbeddedOcrAborted(options.signal);
          const normalizedText = normalizeOcrText(result.data.text);
          if (normalizedText.length > 0) {
            pageTexts.push(normalizedText);
          } else {
            emptyPageCount += 1;
          }

          if (typeof result.data.confidence === 'number') {
            confidences.push(result.data.confidence);
          }
        } finally {
          page.cleanup?.();
          canvas.width = 1;
          canvas.height = 1;
        }
      }

      const combinedText = normalizeOcrText(pageTexts.join('\n\n'));
      if (combinedText.length === 0) {
        throw new Error('Embedded OCR ไม่พบข้อความที่ใช้สร้าง DS-01 scaffold ได้');
      }

      const averageConfidence = confidences.length > 0
        ? Math.round((confidences.reduce((sum, value) => sum + value, 0) / confidences.length) * 10) / 10
        : null;

      const warnings: string[] = [];
      if (pageCount >= 6) {
        warnings.push('Embedded OCR ประมวลผลหลายหน้า ควรตรวจว่าข้อความครบถ้วนก่อนใช้ scaffold');
      }
      if (emptyPageCount > 0) {
        warnings.push(`Embedded OCR ไม่พบข้อความชัดเจนใน ${emptyPageCount} หน้า ควรตรวจภาพสแกนต้นฉบับเพิ่ม`);
      }
      if (averageConfidence !== null && averageConfidence < 72) {
        warnings.push('Embedded OCR confidence อยู่ในระดับ review ควรตรวจสะกดและตัวเลขสำคัญเทียบต้นฉบับ');
      }

      options.onProgress?.({
        phase: 'recognizing_text',
        progress: 1,
        pageNumber: pageCount,
        pageCount,
        message: `ocr complete for ${pageCount} pages`,
      });

      return {
        text: combinedText,
        pageCount,
        averageConfidence,
        warnings: takeUnique(warnings, 3),
      };
    } finally {
      await terminateWorker();
      document?.cleanup?.();
      await document?.destroy?.();
      await loadingTask.destroy?.();
    }
  } catch (error) {
    if (options.signal?.aborted) {
      throw createEmbeddedOcrAbortError();
    }

    throw error;
  } finally {
    options.signal?.removeEventListener('abort', handleAbort);
  }
}