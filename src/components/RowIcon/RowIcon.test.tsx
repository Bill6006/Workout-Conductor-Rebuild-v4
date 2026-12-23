import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { applyLook } from '../../core/look/look';
import { RowIcon } from './RowIcon';

describe("a row's sign", () => {
  it('is drawn in Knurl, and kept from a screen reader', () => {
    applyLook({ look: 'knurl' });
    const { container } = render(<RowIcon name="goals" />);
    expect(container.querySelector('svg')).not.toBeNull();
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('is not there in Classic, for a row without one, or for a name it does not know', () => {
    applyLook({ look: 'classic' });
    expect(render(<RowIcon name="goals" />).container).toBeEmptyDOMElement();
    applyLook({ look: 'knurl' });
    expect(render(<RowIcon name={undefined} />).container).toBeEmptyDOMElement();
    expect(render(<RowIcon name="constructor" />).container).toBeEmptyDOMElement();
  });
});
