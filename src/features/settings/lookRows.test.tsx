import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { updateLocalSettings } from '../../core/storage/localSettings';
import { Providers, createTestStore } from '../../test/testStore';
import { LookRows } from './LookRows';

function shown(setup?: (handle: ReturnType<typeof createTestStore>) => void) {
  const handle = createTestStore();
  setup?.(handle);
  render(
    <Providers store={handle.store}>
      <LookRows />
    </Providers>,
  );
  return handle;
}

const look = () => screen.getByRole('radiogroup', { name: 'Look' });
const accents = () => screen.queryByRole('radiogroup', { name: 'Accent color' });

describe('the look in Settings', () => {
  it('shows Knurl in orange until the lifter chooses, and stores nothing by showing it', () => {
    const { store } = shown();
    expect(within(look()).getByRole('radio', { name: /^Knurl/ })).toBeChecked();
    const row = accents();
    expect(row).not.toBeNull();
    const names = within(row!)
      .getAllByRole('radio')
      .map((item) => item.textContent);
    expect(names).toEqual(['Orange', 'Red', 'Gold', 'Lime', 'Blue']);
    expect(within(row!).getByRole('radio', { name: 'Orange' })).toBeChecked();
    expect(store.getSnapshot().localSettings.look).toBeUndefined();
  });

  it('goes to Classic in one tap, where there is no accent to pick, and back with the same one', async () => {
    const { store } = shown();
    const user = userEvent.setup();
    await user.click(within(accents()!).getByRole('radio', { name: 'Lime' }));
    expect(store.getSnapshot().localSettings.accent).toBe('lime');
    await user.click(within(look()).getByRole('radio', { name: /^Classic/ }));
    expect(store.getSnapshot().localSettings.look).toBe('classic');
    expect(accents()).toBeNull();
    await user.click(within(look()).getByRole('radio', { name: /^Knurl/ }));
    expect(within(accents()!).getByRole('radio', { name: 'Lime' })).toBeChecked();
  });

  it('is kept on the device, beside the other settings', async () => {
    const { store, storage } = shown(({ storage: kept, store: opened }) => {
      updateLocalSettings({ restSounds: false }, kept);
      opened.updateLocalSettings({});
    });
    const user = userEvent.setup();
    await user.click(within(look()).getByRole('radio', { name: /^Classic/ }));
    expect(store.getSnapshot().localSettings.restSounds).toBe(false);
    const again = createTestStore({ storage });
    expect(again.store.getSnapshot().localSettings).toMatchObject({
      look: 'classic',
      restSounds: false,
    });
  });
});
