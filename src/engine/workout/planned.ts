import type { WorkoutRecord } from '../../core/validation/workoutRecord';

/**
 * A plan read ahead as the workout it would leave (`syntheticRecord` and the like): made to plan the
 * days after it, never saved. It says what the plan holds, and nothing of what its lifter does.
 */
const PLANNED = 'planned-';

export const plannedId = (at: string): string => `${PLANNED}${at}`;

export const isPlanned = (record: Pick<WorkoutRecord, 'id'>): boolean =>
  record.id.startsWith(PLANNED);
