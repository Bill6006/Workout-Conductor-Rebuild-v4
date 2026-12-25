import { createContext } from 'react';

/**
 * Whether the row an editor stands in is open. A row keeps its editor in the page while it is closed
 * (`DisclosureRow`), so one that works something out as it is read stops while no one reads it.
 */
export const RowOpenContext = createContext(true);
