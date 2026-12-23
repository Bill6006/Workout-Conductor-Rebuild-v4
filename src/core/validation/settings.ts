import { z } from 'zod';
import { ACCENTS, LOOKS } from '../look/look';

/**
 * Small settings kept in localStorage. Durable data (profile, locations,
 * workouts) never lives here; see docs/data-model.md.
 */

export const LOCAL_SETTINGS_SCHEMA_VERSION = 1;

export const LocalSettingsSchema = z.looseObject({
  schemaVersion: z.literal(LOCAL_SETTINGS_SCHEMA_VERSION),
  onboardingCompletedAt: z.iso.datetime().nullable(),
  lastExportAt: z.iso.datetime().nullable(),
  lastImportAt: z.iso.datetime().nullable(),
  /** This device's id for the cloud copy; generated once, never exported or restored. */
  deviceId: z.string().min(1).nullable().default(null),
  /** Ticks and a tone as a rest ends. On this device only. */
  restSounds: z.boolean().default(true),
  /** Notifications while the app is in the background; off until the switch is turned on. */
  notifications: z.boolean().default(false),
  /** The look the app wears on this device; absent until chosen, and one it does not know is absent. */
  look: z.enum(LOOKS).optional().catch(undefined),
  /** Knurl's accent colour, kept while Classic is on. */
  accent: z.enum(ACCENTS).optional().catch(undefined),
});

export type LocalSettings = z.infer<typeof LocalSettingsSchema>;

export const DEFAULT_LOCAL_SETTINGS: LocalSettings = {
  schemaVersion: LOCAL_SETTINGS_SCHEMA_VERSION,
  onboardingCompletedAt: null,
  lastExportAt: null,
  lastImportAt: null,
  deviceId: null,
  restSounds: true,
  notifications: false,
};
