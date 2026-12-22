import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import type { UserProfile } from '../../../core/validation/profile';
import { weeklyTargets } from '../../../engine/volume/weeklyVolume';
import { createDraft, type ProfileDraft } from '../draft';
import {
  PHYSIQUE_CHANGES,
  PHYSIQUE_KEEPS,
  PHYSIQUE_RESEARCH,
  physiqueSummary,
  physiqueTargetLine,
  physiqueTargets,
} from '../physiqueText';
import { PhysiqueEditor } from './PhysiqueEditor';

/**
 * The Physique Goal's editor (docs/research/physique-goal.md): its five choices, what each asks of
 * the week in sets, and the words that say the app's recovery, safety and progression rules stay in
 * charge.
 */

const NOW = '2026-09-18T12:00:00.000Z';

function Harness({
  initial,
  onDraft,
}: {
  initial: ProfileDraft;
  onDraft: (draft: ProfileDraft) => void;
}) {
  const [draft, setDraft] = useState(initial);
  return (
    <PhysiqueEditor
      draft={draft}
      onChange={(next) => {
        setDraft(next);
        onDraft(next);
      }}
    />
  );
}

function setup(patch: Partial<UserProfile> = {}) {
  const base = createDraft(NOW);
  let latest: ProfileDraft = {
    ...base,
    profile: { ...base.profile, goals: { primary: 'build-muscle', secondary: 'none' }, ...patch },
  };
  render(<Harness initial={latest} onDraft={(draft) => (latest = draft)} />);
  return { user: userEvent.setup(), profile: () => latest.profile };
}

const goals = () => screen.getByRole('radiogroup', { name: 'Physique goal' });
const choice = (name: RegExp) => within(goals()).getByRole('radio', { name });
const muscles = () => screen.getByRole('group', { name: 'Muscles to emphasise' });
const targets = () => screen.getByTestId('physique-targets');

describe('the Physique goal control', () => {
  it('offers the five physiques, each with one line, Balanced chosen on a profile with none', () => {
    setup();
    expect(
      within(goals())
        .getAllByRole('radio')
        .map((radio) => radio.textContent),
    ).toEqual([
      'Balanced muscularEvery muscle as your goals weight it',
      'V-taper / athleticLats and side delts most, upper chest and arms a little',
      'Bigger upper bodyChest, back, shoulders and arms',
      'Bigger lower bodyQuads, hamstrings, glutes and calves',
      'Custom emphasisUp to six muscles you pick',
    ]);
    expect(choice(/^Balanced muscular/)).toBeChecked();
    expect(targets()).toHaveTextContent(
      'No muscle is asked for more: the week goes where your goals put it.',
    );
    expect(screen.queryByRole('group', { name: 'Muscles to emphasise' })).toBeNull();
  });

  it('says what the V-taper asks of the week, in the sets the plan reads', async () => {
    const { user, profile } = setup();
    await user.click(choice(/^V-taper/));
    expect(profile().physique).toEqual({ goal: 'v-taper' });
    expect(choice(/^V-taper/)).toBeChecked();
    expect(
      within(targets())
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Side delts: 13 sets a week, 10 without it.',
      'Lats: 13 sets a week, 10 without it.',
      'Upper chest: 12 sets a week, 10 without it.',
      'Biceps: 11 sets a week, 10 without it.',
      'Triceps: 11 sets a week, 10 without it.',
    ]);
    // The numbers are the plan's own.
    expect(weeklyTargets(profile()).lats).toBe(13);
    // Nothing is said of the abs or the obliques: the V-taper asks no more of them.
    expect(targets()).not.toHaveTextContent(/abs|obliques/i);
  });

  it('says what it changes and what stays in charge', async () => {
    const { user } = setup();
    await user.click(choice(/^Bigger upper body/));
    const why = screen.getByTestId('physique-why');
    expect(why).toHaveTextContent(PHYSIQUE_CHANGES);
    expect(screen.getByTestId('physique-keeps')).toHaveTextContent(PHYSIQUE_KEEPS);
    expect(PHYSIQUE_KEEPS).toContain('never overrides how you recover or progress');
    expect(PHYSIQUE_KEEPS).toContain(
      'Recovery windows, your check-in, and pain and joint limits still decide whether a muscle trains today',
    );
    expect(PHYSIQUE_KEEPS).toContain('every lift moves up by the same rules as before');
    // The review: the app has no weekly cap on a muscle's sets, and the words named one.
    expect(`${PHYSIQUE_KEEPS} ${PHYSIQUE_CHANGES}`).not.toMatch(/weekly cap/i);
    expect(PHYSIQUE_CHANGES).toContain("where the week's sets go");
  });

  it('folds the research away, with what is judgement said as judgement', async () => {
    const { user } = setup();
    const research = screen.getByTestId('physique-research');
    expect(research).not.toHaveAttribute('open');
    await user.click(within(research).getByText('The research'));
    expect(research).toHaveAttribute('open');
    expect(within(research).getAllByRole('listitem')).toHaveLength(PHYSIQUE_RESEARCH.length);
    // What the studies found is said as theirs, not as a rule of nature.
    expect(research).toHaveTextContent('In the studies read, people rating pictures of men');
    expect(research).toHaveTextContent('The preference varies between cultures');
    expect(research).toHaveTextContent('no study gives a ratio to train toward');
    expect(research).toHaveTextContent('is not settled');
    expect(research).toHaveTextContent('That is judgement from anatomy, not a trial.');
    expect(research).toHaveTextContent('it asks three more sets a week at most, and never past 18');
  });

  it('names a muscle the goals already take to the most', async () => {
    const { user } = setup({ goals: { primary: 'bigger-chest', secondary: 'overall-size' } });
    await user.click(choice(/^Bigger upper body/));
    expect(targets()).toHaveTextContent(
      'Chest: 18 sets a week, already the most a muscle is asked for.',
    );
    expect(targets()).toHaveTextContent('Side delts: 12 sets a week, 10 without it.');
  });
});

describe('Custom emphasis', () => {
  it('offers every muscle but the lower back, and asks for a pick', async () => {
    const { user, profile } = setup();
    await user.click(choice(/^Custom emphasis/));
    expect(profile().physique).toEqual({ goal: 'custom' });
    const chips = within(muscles()).getAllByRole('button');
    expect(chips).toHaveLength(17);
    expect(chips.map((chip) => chip.textContent)).not.toContain('Lower back');
    expect(chips.map((chip) => chip.textContent)).toContain('Obliques');
    expect(targets()).toHaveTextContent('Pick a muscle to ask the week for more of it.');
    expect(screen.getByTestId('physique-picked')).toHaveTextContent('0 picked.');
  });

  it('keeps the muscles picked in the catalog’s order, and says what each is asked', async () => {
    const { user, profile } = setup();
    await user.click(choice(/^Custom emphasis/));
    await user.click(within(muscles()).getByRole('button', { name: 'Calves' }));
    await user.click(within(muscles()).getByRole('button', { name: 'Lats' }));
    expect(profile().physique).toEqual({ goal: 'custom', emphasis: ['lats', 'calves'] });
    expect(within(muscles()).getByRole('button', { name: 'Lats' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByTestId('physique-picked')).toHaveTextContent('2 picked.');
    expect(
      within(targets())
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Lats: 13 sets a week, 10 without it.', 'Calves: 6 sets a week, 5 without it.']);
    // A tap again takes it off.
    await user.click(within(muscles()).getByRole('button', { name: 'Calves' }));
    expect(profile().physique?.emphasis).toEqual(['lats']);
  });

  it('gives five or six muscles a lesser share each', async () => {
    const { user, profile } = setup();
    await user.click(choice(/^Custom emphasis/));
    for (const name of ['Chest', 'Lats', 'Biceps', 'Triceps']) {
      await user.click(within(muscles()).getByRole('button', { name }));
    }
    expect(targets()).toHaveTextContent('Lats: 13 sets a week, 10 without it.');
    await user.click(within(muscles()).getByRole('button', { name: 'Quads' }));
    expect(profile().physique?.emphasis).toHaveLength(5);
    expect(targets()).toHaveTextContent('Lats: 12 sets a week, 10 without it.');
    expect(targets()).not.toHaveTextContent('13 sets');
  });

  it('takes no seventh muscle, and says six is the most', async () => {
    const { user, profile } = setup();
    const chip = (name: string) => within(muscles()).getByRole('button', { name });
    await user.click(choice(/^Custom emphasis/));
    const six = ['Lats', 'Biceps', 'Triceps', 'Quads', 'Glutes', 'Calves'];
    for (const name of six.slice(0, 5)) await user.click(chip(name));
    // Five picked: every chip still takes a tap.
    expect(chip('Chest')).not.toHaveAttribute('aria-disabled');
    await user.click(chip('Calves'));
    const line = screen.getByTestId('physique-picked');
    expect(line).toHaveTextContent('6 picked, the most it takes. Take one off to add another.');
    expect(line).toHaveAttribute('aria-live', 'polite');
    const picked = ['lats', 'biceps', 'triceps', 'quads', 'glutes', 'calves'];
    expect(profile().physique?.emphasis).toEqual(picked);

    // A seventh that comes earlier in the catalog, and one that comes later: neither is taken,
    // and none of the six is dropped for it (the review: the first of them once pushed the last out).
    for (const name of ['Chest', 'Abs']) {
      await user.click(chip(name));
      expect(profile().physique?.emphasis, name).toEqual(picked);
      expect(chip(name)).toHaveAttribute('aria-pressed', 'false');
    }
    // The chips it will not take say so to a screen reader, and keep the focus a disabled button
    // loses; the six picked do not.
    for (const name of ['Chest', 'Abs', 'Obliques', 'Side delts']) {
      expect(chip(name), name).toHaveAttribute('aria-disabled', 'true');
      expect(chip(name)).not.toBeDisabled();
    }
    for (const name of six) expect(chip(name), name).not.toHaveAttribute('aria-disabled');

    // One taken off, another goes in.
    await user.click(chip('Glutes'));
    expect(chip('Chest')).not.toHaveAttribute('aria-disabled');
    expect(line).toHaveTextContent('5 picked.');
    await user.click(chip('Chest'));
    expect(profile().physique?.emphasis).toEqual([
      'chest',
      'lats',
      'biceps',
      'triceps',
      'quads',
      'calves',
    ]);
  });

  it('says how many are picked in a polite live region', async () => {
    const { user } = setup();
    await user.click(choice(/^Custom emphasis/));
    await user.click(within(muscles()).getByRole('button', { name: 'Lats' }));
    const line = screen.getByTestId('physique-picked');
    expect(line).toHaveTextContent('1 picked.');
    expect(line).toHaveAttribute('aria-live', 'polite');
  });

  it('makes the obliques a priority only by the lifter’s own pick', async () => {
    const { user, profile } = setup();
    for (const name of [/^V-taper/, /^Bigger upper body/, /^Bigger lower body/]) {
      await user.click(choice(name));
      expect(weeklyTargets(profile()).obliques).toBe(5);
    }
    await user.click(choice(/^Custom emphasis/));
    await user.click(within(muscles()).getByRole('button', { name: 'Obliques' }));
    expect(weeklyTargets(profile()).obliques).toBe(6);
    expect(targets()).toHaveTextContent('Obliques: 6 sets a week, 5 without it.');
  });

  it('keeps its muscles while another physique is chosen, there on the way back', async () => {
    const { user, profile } = setup();
    await user.click(choice(/^Custom emphasis/));
    await user.click(within(muscles()).getByRole('button', { name: 'Glutes' }));
    await user.click(choice(/^V-taper/));
    expect(profile().physique).toEqual({ goal: 'v-taper', emphasis: ['glutes'] });
    // The muscles kept ask nothing while the V-taper is chosen.
    expect(weeklyTargets(profile()).glutes).toBe(10);
    expect(screen.queryByRole('group', { name: 'Muscles to emphasise' })).toBeNull();
    await user.click(choice(/^Custom emphasis/));
    expect(within(muscles()).getByRole('button', { name: 'Glutes' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(weeklyTargets(profile()).glutes).toBe(13);
  });
});

describe('the words of the setting', () => {
  const profile = (physique: UserProfile['physique']): UserProfile => ({
    ...createDraft(NOW).profile,
    goals: { primary: 'build-muscle', secondary: 'none' },
    physique,
  });

  it('names the physique on the Settings row, and Custom’s muscles', () => {
    expect(physiqueSummary(profile(undefined))).toBe('Balanced muscular');
    expect(physiqueSummary(profile({ goal: 'balanced' }))).toBe('Balanced muscular');
    expect(physiqueSummary(profile({ goal: 'v-taper' }))).toBe('V-taper / athletic');
    expect(physiqueSummary(profile({ goal: 'upper-body' }))).toBe('Bigger upper body');
    expect(physiqueSummary(profile({ goal: 'lower-body' }))).toBe('Bigger lower body');
    expect(physiqueSummary(profile({ goal: 'custom' }))).toBe('Custom: no muscles picked yet');
    expect(physiqueSummary(profile({ goal: 'custom', emphasis: ['calves'] }))).toBe(
      'Custom: calves',
    );
    expect(physiqueSummary(profile({ goal: 'custom', emphasis: ['calves', 'lats'] }))).toBe(
      'Custom: lats and calves',
    );
    expect(
      physiqueSummary(profile({ goal: 'custom', emphasis: ['side-delts', 'lats', 'glutes'] })),
    ).toBe('Custom: side delts, lats and glutes');
    // More than three: the first three by name and the rest counted, so the row stays two lines.
    expect(
      physiqueSummary(
        profile({ goal: 'custom', emphasis: ['side-delts', 'lats', 'glutes', 'calves'] }),
      ),
    ).toBe('Custom: side delts, lats, glutes and 1 more');
    expect(
      physiqueSummary(
        profile({
          goal: 'custom',
          emphasis: [
            'upper-chest',
            'side-delts',
            'rear-delts',
            'upper-back',
            'hamstrings',
            'obliques',
          ],
        }),
      ),
    ).toBe('Custom: upper chest, side delts, rear delts and 3 more');
  });

  it('reads each muscle’s sets from the rule the plan reads', () => {
    const taper = profile({ goal: 'v-taper' });
    const rows = physiqueTargets(taper);
    expect(rows.map((row) => row.muscle)).toEqual([
      'side-delts',
      'lats',
      'upper-chest',
      'biceps',
      'triceps',
    ]);
    for (const row of rows) {
      expect(row.sets).toBe(weeklyTargets(taper)[row.muscle]);
      expect(row.without).toBe(weeklyTargets(profile(undefined))[row.muscle]);
    }
    expect(physiqueTargets(profile(undefined))).toEqual([]);
    expect(physiqueTargetLine({ muscle: 'lats', name: 'Lats', sets: 13, without: 10 })).toBe(
      'Lats: 13 sets a week, 10 without it.',
    );
    expect(physiqueTargetLine({ muscle: 'chest', name: 'Chest', sets: 18, without: 18 })).toBe(
      'Chest: 18 sets a week, already the most a muscle is asked for.',
    );
  });
});
