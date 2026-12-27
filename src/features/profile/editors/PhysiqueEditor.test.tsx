import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { MUSCLE_IDS, type MuscleId } from '../../../catalog/muscles/muscles';
import { createDefaultProfile, type UserProfile } from '../../../core/validation/profile';
import type { UsualTraining, WeeklySets } from '../../../engine/planning/weeksAhead';
import { weeklyTargets } from '../../../engine/volume/weeklyVolume';
import { createDraft, type ProfileDraft } from '../draft';
import {
  PHYSIQUE_CHANGES,
  PHYSIQUE_KEEPS,
  PHYSIQUE_PLAN_NONE,
  PHYSIQUE_PLAN_DELOAD,
  PHYSIQUE_PLAN_GIVES,
  PHYSIQUE_PLAN_SAME,
  PHYSIQUE_PLAN_SHORT,
  PHYSIQUE_PLAN_WORKING,
  PHYSIQUE_RESEARCH,
  physiqueRoomLine,
  physiqueRows,
  physiqueSummary,
  physiquePlanRead,
} from '../physiqueText';
import type { PlannedSets } from '../usePlannedSets';
import { PhysiqueEditor } from './PhysiqueEditor';

/**
 * The Physique Goal's editor (docs/research/physique-goal.md): its five choices, what the lifter's
 * own plan gives each muscle beside what the week asks for it (docs/research/physique-delivery.md),
 * and the words that say every other muscle keeps its week and the app's recovery, safety and
 * progression rules stay in charge.
 */

const NOW = '2026-09-18T12:00:00.000Z';

const WORKING: PlannedSets = {
  withIt: null,
  without: null,
  done: false,
  deload: false,
  usual: null,
};

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
/** Every planned session of a week, each of so many minutes. */
const everyOne = (sessions: number, minutes: number): UsualTraining => ({
  made: sessions,
  of: sessions,
  days: DAYS.slice(0, sessions).map((day) => ({ day, minutes })),
});
const SCHEDULE = createDefaultProfile(NOW).schedule;

/** A week's sets: these muscles' own, and nothing for the rest. */
const weekOf = (sets: Partial<Record<MuscleId, number>>): WeeklySets =>
  Object.fromEntries(MUSCLE_IDS.map((muscle) => [muscle, sets[muscle] ?? 0])) as WeeklySets;

function Harness({
  initial,
  onDraft,
  planned,
}: {
  initial: ProfileDraft;
  onDraft: (draft: ProfileDraft) => void;
  planned: PlannedSets;
}) {
  const [draft, setDraft] = useState(initial);
  return (
    <PhysiqueEditor
      draft={draft}
      onChange={(next) => {
        setDraft(next);
        onDraft(next);
      }}
      planned={planned}
    />
  );
}

function setup(patch: Partial<UserProfile> = {}, planned: PlannedSets = WORKING) {
  const base = createDraft(NOW);
  let latest: ProfileDraft = {
    ...base,
    profile: { ...base.profile, goals: { primary: 'build-muscle', secondary: 'none' }, ...patch },
  };
  const { unmount } = render(
    <Harness initial={latest} onDraft={(draft) => (latest = draft)} planned={planned} />,
  );
  return { user: userEvent.setup(), profile: () => latest.profile, unmount };
}

const goals = () => screen.getByRole('radiogroup', { name: 'Physique goal' });
const choice = (name: RegExp) => within(goals()).getByRole('radio', { name });
const muscles = () => screen.getByRole('group', { name: 'Muscles to emphasise' });
const targets = () => screen.getByTestId('physique-targets');
/** Each muscle's row of the table: its name, without the physique, with it, and the target. */
const table = () =>
  within(targets())
    .getAllByRole('row')
    .slice(1)
    .map((row) => [...row.children].map((cell) => cell.textContent));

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

  it('says what the V-taper asks of the week while the plan’s own sets are worked out', async () => {
    const { user, profile } = setup();
    await user.click(choice(/^V-taper/));
    expect(profile().physique).toEqual({ goal: 'v-taper' });
    expect(choice(/^V-taper/)).toBeChecked();
    expect(
      within(targets())
        .getAllByRole('columnheader')
        .map((head) => head.textContent),
    ).toEqual(['Muscle', 'Without it', 'Your plan', 'Target']);
    expect(targets()).toHaveAccessibleName('Sets a week');
    expect(table()).toEqual([
      ['Side delts', '…', '…', '13'],
      ['Lats', '…', '…', '13'],
      ['Upper chest', '…', '…', '12'],
      ['Biceps', '…', '…', '11'],
      ['Triceps', '…', '…', '11'],
    ]);
    // The targets are the plan's own.
    expect(weeklyTargets(profile()).lats).toBe(13);
    // Nothing is said of the abs or the obliques: the V-taper asks no more of them.
    expect(targets()).not.toHaveTextContent(/abs|obliques/i);
    const read = screen.getByTestId('physique-plan-read');
    expect(read).toHaveTextContent(PHYSIQUE_PLAN_WORKING);
    expect(read).toHaveAttribute('aria-live', 'polite');
    expect(screen.queryByTestId('physique-plan-short')).toBeNull();
  });

  it('sets what the lifter’s own plan gives beside each target, to the nearest half set', () => {
    setup(
      { physique: { goal: 'v-taper' } },
      {
        ...WORKING,
        withIt: weekOf({
          'side-delts': 8.33,
          lats: 13.5,
          'upper-chest': 6.67,
          biceps: 14,
          triceps: 11,
        }),
        without: weekOf({
          'side-delts': 6,
          lats: 12.67,
          'upper-chest': 5.4,
          biceps: 17.5,
          triceps: 16,
        }),
        done: true,
        usual: everyOne(4, 60),
      },
    );
    // The arms past their target give; the muscles short of theirs take. To the whole set, two sets
    // more in three weeks read as none ("Lats 11, 11"), under a session said to have two more.
    expect(table()).toEqual([
      ['Side delts', '6', '8.5', '13'],
      ['Lats', '12.5', '13.5', '13'],
      ['Upper chest', '5.5', '6.5', '12'],
      ['Biceps', '17.5', '14', '11'],
      ['Triceps', '16', '11', '11'],
    ]);
    expect(screen.getByTestId('physique-plan-read')).toHaveTextContent(
      physiquePlanRead(null, SCHEDULE),
    );
    // The second review: "arms a little", and the arms had four sets fewer, with no word of why.
    const short = screen.getByTestId('physique-plan-short');
    expect(short.textContent).toBe(
      `${PHYSIQUE_PLAN_GIVES} ${PHYSIQUE_PLAN_SHORT} More or longer sessions make room for more.`,
    );
  });

  it('says why a muscle has fewer sets only where one does, its target met or not', () => {
    const show = (lats: number, biceps: number, bicepsWithout = 16) => {
      const { unmount } = setup(
        { physique: { goal: 'custom', emphasis: ['lats', 'biceps'] } },
        {
          ...WORKING,
          withIt: weekOf({ lats, biceps }),
          without: weekOf({ lats: 12, biceps: bicepsWithout }),
          done: true,
          usual: everyOne(4, 60),
        },
      );
      const text = screen.queryByTestId('physique-plan-short')?.textContent;
      unmount();
      return text;
    };
    // Every target met: nothing is short, and the biceps' two sets went to the lats.
    expect(show(13, 14)).toBe(PHYSIQUE_PLAN_GIVES);
    expect(show(13, 16)).toBeUndefined();
    expect(show(12, 16)).toBe(`${PHYSIQUE_PLAN_SAME} More or longer sessions make room for more.`);
    // One short of its own target gives nothing: its half set fewer is the weeks falling otherwise.
    expect(show(13, 10, 10.5)).toBe(
      `${PHYSIQUE_PLAN_SHORT} More or longer sessions make room for more.`,
    );
  });

  it('says why the plan is short once both its columns are read, and not from one of them', () => {
    setup(
      { physique: { goal: 'custom', emphasis: ['lats'] } },
      { ...WORKING, withIt: weekOf({ lats: 11 }) },
    );
    expect(table()).toEqual([['Lats', '…', '11', '13']]);
    expect(screen.getByTestId('physique-plan-read')).toHaveTextContent(PHYSIQUE_PLAN_WORKING);
    expect(screen.queryByTestId('physique-plan-short')).toBeNull();
  });

  it('says so plainly where the plan has nothing to spare, and what would make room', () => {
    // Two short sessions a week, say: a V-taper then moves no set, and the card does not hide it.
    const week = weekOf({ 'side-delts': 4, lats: 11, 'upper-chest': 6, biceps: 15, triceps: 16 });
    setup(
      { physique: { goal: 'v-taper' } },
      { ...WORKING, withIt: week, without: week, done: true },
    );
    expect(screen.getByTestId('physique-plan-short')).toHaveTextContent(PHYSIQUE_PLAN_SAME);
  });

  it('says what would make room for more: only what the lifter has left to add', () => {
    const room = (sessions: number, minutes: number) =>
      physiqueRoomLine(everyOne(sessions, minutes));
    expect(room(4, 60)).toBe('More or longer sessions make room for more.');
    expect(room(5, 90)).toBe('More sessions make room for more.');
    expect(room(6, 30)).toBe('Longer sessions make room for more.');
    // At six a week from 45 minutes on the targets are about met: nothing to add.
    expect(room(6, 45)).toBeNull();
    expect(room(7, 90)).toBeNull();
    // Read at what the lifter trains: six planned at an hour, and four of them made at 45 minutes.
    expect(physiqueRoomLine({ ...everyOne(4, 45), of: 6 })).toBe(
      'More or longer sessions make room for more.',
    );
    // A catch-up's own length is no session to make longer.
    expect(physiqueRoomLine({ made: 5, of: 4, days: [{ day: 'sat', minutes: null }] })).toBe(
      'More sessions make room for more.',
    );

    setup(
      {
        physique: { goal: 'custom', emphasis: ['lats'] },
        schedule: { ...SCHEDULE, weeklyFrequency: 6, typicalDurationMinutes: 60 },
      },
      {
        ...WORKING,
        withIt: weekOf({ lats: 11 }),
        without: weekOf({ lats: 10 }),
        done: true,
        usual: everyOne(6, 60),
      },
    );
    expect(screen.getByTestId('physique-plan-short').textContent).toBe(PHYSIQUE_PLAN_SHORT);
  });

  it('says which sessions they are read at, and their lengths, where those are not the plan’s', () => {
    const physique = { goal: 'custom' as const, emphasis: ['lats' as const] };
    const week = weekOf({ lats: 11 });
    const read = (usual: PlannedSets['usual']) => {
      const { unmount } = setup(
        { physique },
        { ...WORKING, withIt: week, without: week, done: true, usual },
      );
      const text = screen.getByTestId('physique-plan-read').textContent;
      unmount();
      return text;
    };
    const weeks = 'Your plan is the average of the next three weeks';
    const assists = 'A lift counts half for a muscle that only assists.';
    expect(read(everyOne(4, 60))).toBe(
      `${weeks} if you train every planned session at its full length. ${assists}`,
    );
    expect(read({ ...everyOne(4, 60), made: 3.5 })).toBe(
      `${weeks} as you usually train: about 3.5 of 4 sessions a week, 60 min each. ${assists}`,
    );
    // Every session, some of them shorter than planned: read at their full length, the weeks of a
    // lifter who cuts them came to up to four sets a muscle fewer than the card said.
    expect(
      read({
        made: 3,
        of: 3,
        days: [
          { day: 'mon', minutes: 60 },
          { day: 'wed', minutes: 45 },
          { day: 'fri', minutes: 45 },
        ],
      }),
    ).toBe(
      `${weeks} as you usually train: all 3 sessions a week, Mon at 60 min, Wed and Fri at 45 min. ${assists}`,
    );
    expect(
      read({
        made: 4,
        of: 3,
        days: [
          { day: 'mon', minutes: 60 },
          { day: 'wed', minutes: 60 },
          { day: 'fri', minutes: 60 },
          { day: 'sat', minutes: null },
        ],
      }),
    ).toBe(
      `${weeks} as you usually train: about 4 sessions a week, 3 of them planned, Mon, Wed and Fri at 60 min, Sat an extra workout. ${assists}`,
    );
  });

  it('says that a deload week is among those read, once they are', () => {
    const physique = { goal: 'custom' as const, emphasis: ['lats' as const] };
    const week = weekOf({ lats: 11 });
    const { unmount } = setup({ physique }, { ...WORKING, deload: true });
    const read = () => screen.getByTestId('physique-plan-read');
    expect(read()).not.toHaveTextContent(PHYSIQUE_PLAN_DELOAD);
    unmount();
    setup({ physique }, { ...WORKING, withIt: week, without: week, done: true, deload: true });
    expect(read()).toHaveTextContent(`${physiquePlanRead(null, SCHEDULE)} ${PHYSIQUE_PLAN_DELOAD}`);
  });

  it('says nothing of a target missed where the plan meets every one', () => {
    setup(
      { physique: { goal: 'custom', emphasis: ['lats'] } },
      { ...WORKING, withIt: weekOf({ lats: 12.8 }), without: weekOf({ lats: 12 }), done: true },
    );
    expect(table()).toEqual([['Lats', '12', '13', '13']]);
    expect(screen.queryByTestId('physique-plan-short')).toBeNull();
  });

  it('says so where the plan’s own sets cannot be worked out, with the targets standing', () => {
    setup({ physique: { goal: 'custom', emphasis: ['lats'] } }, { ...WORKING, done: true });
    expect(table()).toEqual([['Lats', '–', '–', '13']]);
    expect(screen.getByTestId('physique-plan-read')).toHaveTextContent(PHYSIQUE_PLAN_NONE);
  });

  it('says what it changes, that no other muscle pays for it, and what stays in charge', async () => {
    const { user } = setup();
    await user.click(choice(/^Bigger upper body/));
    expect(screen.getByTestId('physique-changes')).toHaveTextContent(PHYSIQUE_CHANGES);
    expect(screen.getByTestId('physique-keeps')).toHaveTextContent(PHYSIQUE_KEEPS);
    expect(PHYSIQUE_CHANGES).toContain('Your goals still choose each day’s session');
    expect(PHYSIQUE_KEEPS).toContain(
      'It takes sets only from muscles that keep their own weekly target without them, and none from your legs or your core. Muscles your goals name keep the higher target your goals set.',
    );
    expect(PHYSIQUE_KEEPS).toContain('never overrides how you recover or progress');
    expect(PHYSIQUE_KEEPS).toContain(
      'Recovery windows, your check-in, and pain and joint limits still decide whether a muscle trains today',
    );
    expect(PHYSIQUE_KEEPS).toContain('every lift moves up by the same rules as before');
    // The review: the app has no weekly cap on a muscle's sets, and the words named one.
    expect(`${PHYSIQUE_KEEPS} ${PHYSIQUE_CHANGES}`).not.toMatch(/weekly cap/i);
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
    expect(research).toHaveTextContent('Sets move only from a muscle that has plenty.');
  });

  it('names a muscle the goals already take to the most, at that target', async () => {
    const { user } = setup({ goals: { primary: 'bigger-chest', secondary: 'overall-size' } });
    await user.click(choice(/^Bigger upper body/));
    expect(table()).toContainEqual(['Chest', '…', '…', '18']);
    expect(table()).toContainEqual(['Side delts', '…', '…', '12']);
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
    expect(table()).toEqual([
      ['Lats', '…', '…', '13'],
      ['Calves', '…', '…', '6'],
    ]);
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
    expect(table()).toContainEqual(['Lats', '…', '…', '13']);
    await user.click(within(muscles()).getByRole('button', { name: 'Quads' }));
    expect(profile().physique?.emphasis).toHaveLength(5);
    expect(table().map((row) => row[3])).toEqual(['12', '12', '12', '12', '12']);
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
    expect(table()).toEqual([['Obliques', '…', '…', '6']]);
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

  it('reads each muscle’s target from the rule the plan reads', () => {
    const taper = profile({ goal: 'v-taper' });
    const planned = { withIt: weekOf({ lats: 11.33 }), without: weekOf({ lats: 10.67 }) };
    const rows = physiqueRows(taper, planned);
    expect(rows.map((row) => row.muscle)).toEqual([
      'side-delts',
      'lats',
      'upper-chest',
      'biceps',
      'triceps',
    ]);
    for (const row of rows) expect(row.target).toBe(weeklyTargets(taper)[row.muscle]);
    expect(rows[1]).toEqual({
      muscle: 'lats',
      name: 'Lats',
      without: 10.5,
      plan: 11.5,
      target: 13,
    });
    expect(rows[0]).toMatchObject({ without: 0, plan: 0 });
    expect(physiqueRows(taper, { withIt: null, without: null })[1]).toMatchObject({
      without: null,
      plan: null,
      target: 13,
    });
    expect(physiqueRows(profile(undefined), planned)).toEqual([]);
  });
});
