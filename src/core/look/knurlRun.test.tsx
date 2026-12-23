import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useLook } from './useLook';

function Worn() {
  return <p>{useLook()}</p>;
}

/** scripts/test-knurl.mjs runs the screens' tests again in Knurl: a look that did not take fails. */
describe('the look this run draws the screens in', () => {
  it('is the one it was asked for, and Classic where none was', () => {
    render(<Worn />);
    expect(screen.getByText(process.env.WC_TEST_LOOK ?? 'classic')).toBeInTheDocument();
  });
});
