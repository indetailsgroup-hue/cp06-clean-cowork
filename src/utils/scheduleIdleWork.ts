type IdleWindow = Window & typeof globalThis & {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
};

export function scheduleIdleWork(callback: () => void, delayMs = 300, timeoutMs = 1200) {
  if (typeof window === 'undefined') {
    callback();
    return () => {};
  }

  const browserWindow = window as IdleWindow;

  if (browserWindow.requestIdleCallback) {
    const handle = browserWindow.requestIdleCallback(callback, { timeout: timeoutMs });
    return () => browserWindow.cancelIdleCallback?.(handle);
  }

  const timeoutId = window.setTimeout(callback, delayMs);
  return () => window.clearTimeout(timeoutId);
}