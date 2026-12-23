import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalSettingsSchema, DEFAULT_LOCAL_SETTINGS } from '../validation/settings';
import {
  LOCAL_SETTINGS_KEY,
  createMemoryStorage,
  readLocalSettings,
  updateLocalSettings,
} from '../storage/localSettings';
import { createTestStore } from '../../test/testStore';
import { ACCENTS, LOOKS, applyLook, chosenLook, followLook, lookNow } from './look';
import { useLook } from './useLook';

const root = document.documentElement;

/** What a look puts on the page: put back after each test, whichever look the run is in. */
let before: { look: string | undefined; accent: string | undefined };

beforeEach(() => {
  before = { look: root.dataset.look, accent: root.dataset.accent };
  delete root.dataset.look;
  delete root.dataset.accent;
  document.head.innerHTML = '<meta name="theme-color" content="#0e1012" />';
});

afterEach(() => {
  delete root.dataset.look;
  delete root.dataset.accent;
  if (before.look) root.dataset.look = before.look;
  if (before.accent) root.dataset.accent = before.accent;
  document.head.innerHTML = '';
});

const barColour = () =>
  document.querySelector('meta[name="theme-color"]')?.getAttribute('content') ?? null;

describe('the look on the page', () => {
  it('is Knurl in orange until the lifter chooses', () => {
    expect(chosenLook({})).toEqual({ look: 'knurl', accent: 'orange' });
    applyLook({});
    expect(root.dataset.look).toBe('knurl');
    expect(root.dataset.accent).toBe('orange');
    expect(lookNow()).toBe('knurl');
  });

  it('is Classic, with no accent on it, when Classic is chosen', () => {
    applyLook({ look: 'knurl', accent: 'blue' });
    applyLook({ look: 'classic', accent: 'blue' });
    expect(root.dataset.look).toBe('classic');
    expect(root.dataset.accent).toBeUndefined();
    expect(lookNow()).toBe('classic');
    expect(barColour()).toBe('#0e1012');
  });

  it('puts the same accent back on the way back to Knurl', () => {
    applyLook({ look: 'classic', accent: 'lime' });
    applyLook({ look: 'knurl', accent: 'lime' });
    expect(root.dataset.accent).toBe('lime');
    expect(barColour()).not.toBe('#0e1012');
  });

  it('wears every accent on offer', () => {
    for (const accent of ACCENTS) {
      applyLook({ look: 'knurl', accent });
      expect(root.dataset.accent).toBe(accent);
    }
  });

  it('reads as Classic where nothing was put on the page', () => {
    expect(lookNow()).toBe('classic');
  });
});

describe('following the setting', () => {
  it('wears the saved look at once, and changes with the setting', async () => {
    const storage = createMemoryStorage();
    updateLocalSettings({ look: 'classic' }, storage);
    const { store } = createTestStore({ storage });
    const stop = followLook(store);
    // Before anything is opened from the database: the first screen drawn is already Classic.
    expect(root.dataset.look).toBe('classic');
    store.updateLocalSettings({ look: 'knurl', accent: 'red' });
    expect(root.dataset.look).toBe('knurl');
    expect(root.dataset.accent).toBe('red');
    stop();
    store.updateLocalSettings({ look: 'classic' });
    expect(root.dataset.look).toBe('knurl');
  });

  it('tells a part that is laid out differently, once for each change of look', () => {
    applyLook({ look: 'classic' });
    const seen = vi.fn();
    const { result, unmount } = renderHook(() => {
      const look = useLook();
      seen(look);
      return look;
    });
    expect(result.current).toBe('classic');
    act(() => applyLook({ look: 'knurl' }));
    expect(result.current).toBe('knurl');
    const drawn = seen.mock.calls.length;
    // The accent is the styles' business: nothing is drawn again for it.
    act(() => applyLook({ look: 'knurl', accent: 'gold' }));
    act(() => applyLook({ look: 'knurl', accent: 'gold' }));
    expect(seen).toHaveBeenCalledTimes(drawn);
    unmount();
  });
});

describe('the look as it is stored', () => {
  it('is absent until chosen, and kept once it is', () => {
    const storage = createMemoryStorage();
    expect(readLocalSettings(storage)).toEqual(DEFAULT_LOCAL_SETTINGS);
    expect('look' in readLocalSettings(storage)).toBe(false);
    updateLocalSettings({ look: 'classic', accent: 'lime' }, storage);
    expect(readLocalSettings(storage)).toMatchObject({ look: 'classic', accent: 'lime' });
  });

  it('reads every look and accent on offer', () => {
    for (const look of LOOKS) {
      expect(LocalSettingsSchema.parse({ ...DEFAULT_LOCAL_SETTINGS, look }).look).toBe(look);
    }
    for (const accent of ACCENTS) {
      expect(LocalSettingsSchema.parse({ ...DEFAULT_LOCAL_SETTINGS, accent }).accent).toBe(accent);
    }
  });

  it('takes one it does not know as none, and loses nothing beside it', () => {
    const storage = createMemoryStorage();
    storage.setItem(
      LOCAL_SETTINGS_KEY,
      JSON.stringify({
        ...DEFAULT_LOCAL_SETTINGS,
        onboardingCompletedAt: '2026-09-02T12:05:00.000Z',
        restSounds: false,
        look: 'chrome',
        accent: 7,
      }),
    );
    const settings = readLocalSettings(storage);
    expect(settings.look).toBeUndefined();
    expect(settings.accent).toBeUndefined();
    expect(settings.restSounds).toBe(false);
    expect(settings.onboardingCompletedAt).toBe('2026-09-02T12:05:00.000Z');
  });
});
