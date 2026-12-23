import { ChoiceGroup } from '../../components/Form/ChoiceGroup';
import { PlainRow } from '../../components/Group/Group';
import { RowIcon } from '../../components/RowIcon/RowIcon';
import { ACCENTS, chosenLook, type Accent, type Look } from '../../core/look/look';
import { useAppSelector, useAppStore } from '../../core/state/useAppStore';
import styles from './LookRows.module.css';

const LOOK_OPTIONS: readonly { value: Look; label: string; description: string }[] = [
  { value: 'knurl', label: 'Knurl', description: 'Dark steel, in your accent color' },
  { value: 'classic', label: 'Classic', description: 'The look the app had before' },
];

const ACCENT_NAMES: Record<Accent, string> = {
  orange: 'Orange',
  red: 'Red',
  gold: 'Gold',
  lime: 'Lime',
  blue: 'Blue',
};

/**
 * Which look the app wears on this device, and Knurl's accent colour (docs/reports/knurl-look.md).
 * Either changes the whole app at once, and nothing but how it is drawn. The accent is Knurl's
 * alone: Classic keeps its lime, and the accent picked is there again on the way back.
 */
export function LookRows() {
  const store = useAppStore();
  const settings = useAppSelector((state) => state.localSettings);
  const { look, accent } = chosenLook(settings);
  return (
    <>
      <PlainRow>
        <div className={styles.look}>
          <ChoiceGroup
            label="Look"
            value={look}
            options={LOOK_OPTIONS}
            layout="grid-2"
            onChange={(value) => store.updateLocalSettings({ look: value })}
          />
          <p className={styles.note}>
            Only how the app looks changes: your workouts, coaching and data stay the same.
          </p>
        </div>
      </PlainRow>
      {look === 'knurl' ? (
        <PlainRow testId="accent-row">
          <div className={styles.look}>
            <div className={styles.head}>
              <RowIcon name="look" />
              <p className={styles.text}>
                <span className={styles.name}>Accent color</span>
                <span className={styles.what}>Buttons, switches, charts and your current set</span>
              </p>
            </div>
            <div role="radiogroup" aria-label="Accent color" className={styles.accents}>
              {ACCENTS.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  role="radio"
                  aria-checked={choice === accent}
                  className={styles.accent}
                  onClick={() => store.updateLocalSettings({ accent: choice })}
                >
                  <span className={styles.disc} data-color={choice} aria-hidden="true" />
                  {ACCENT_NAMES[choice]}
                </button>
              ))}
            </div>
          </div>
        </PlainRow>
      ) : null}
    </>
  );
}
