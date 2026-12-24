import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, vi } from 'vitest';

// The service-worker registration hook is a build-time virtual module; tests
// never register a worker. Individual tests may override this mock.
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [false, vi.fn()],
    offlineReady: [false, vi.fn()],
    updateServiceWorker: vi.fn(),
  }),
}));

// jsdom does not implement scrolling; the shell scrolls to top on route change. As in newer browsers,
// each way to scroll gives a promise: an effect that returned one would leave the app blank, as React
// calls what an effect returns once it is done with.
const scrolls = () => Promise.resolve();
Object.defineProperty(window, 'scrollTo', { value: vi.fn(scrolls), writable: true });
Object.defineProperty(window, 'scrollBy', { value: vi.fn(scrolls), writable: true });

// The screens are drawn in Classic, the look of a page nothing was put on. scripts/test-knurl.mjs
// runs the same tests again in Knurl, where some of the same controls stand in other places.
const LOOK = process.env.WC_TEST_LOOK;

// Fresh IndexedDB and localStorage for every test so state never leaks.
beforeEach(() => {
  if (LOOK) document.documentElement.dataset.look = LOOK;
  else delete document.documentElement.dataset.look;
  Object.defineProperty(globalThis, 'indexedDB', {
    value: new IDBFactory(),
    configurable: true,
    writable: true,
  });
  window.localStorage.clear();
  window.location.hash = '';
  // For each test: some put their own in its place, and take that away again.
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: scrolls,
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  cleanup();
});
