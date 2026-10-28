import '@testing-library/jest-dom/vitest';

// Polyfill ResizeObserver for ReactFlow in jsdom
if (typeof window !== 'undefined') {
  if (!window.ResizeObserver) {
    window.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }

  // Polyfill matchMedia
  if (!window.matchMedia) {
    window.matchMedia = (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    });
  }

  // Polyfill DOMMatrixReadOnly if missing
  if (typeof (window as unknown as { DOMMatrixReadOnly: unknown }).DOMMatrixReadOnly === 'undefined') {
    (window as unknown as { DOMMatrixReadOnly: unknown }).DOMMatrixReadOnly = class DOMMatrixReadOnly {
      m11 = 1; m12 = 0; m21 = 0; m22 = 1; m41 = 0; m42 = 0;
    };
  }
}
