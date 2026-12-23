import { useSyncExternalStore } from 'react';
import { lookNow, subscribeToLook, type Look } from './look';

/** The look on the page, for the few parts Knurl lays out differently; styles need nothing. */
export function useLook(): Look {
  return useSyncExternalStore(subscribeToLook, lookNow, lookNow);
}
