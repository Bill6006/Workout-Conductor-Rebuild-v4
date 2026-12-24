import { Component } from 'react';
import { lookBefore } from './strayPress';

interface ByTheClockProps {
  over: boolean;
  /** When it is to end, where a tap can bring that nearer. */
  ends?: string | undefined;
}

/**
 * Stands in a page that changes by itself as something runs out, and has what is on the screen looked
 * at just before (`lookBefore`). A tap that is what ended it has moved its end as well: that is the
 * finger's own doing.
 */
export class ByTheClock extends Component<ByTheClockProps> {
  // The one moment React gives in which what is new is known and what was there still stands.
  override getSnapshotBeforeUpdate(was: ByTheClockProps): null {
    if (this.props.over && !was.over && this.props.ends === was.ends) lookBefore();
    return null;
  }

  // React asks for this one beside it.
  override componentDidUpdate(): void {}

  override render(): null {
    return null;
  }
}
