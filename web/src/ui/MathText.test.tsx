import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MathText } from './RichText';

describe('MathText', () => {
  it('renders $…$ as math without the delimiters', () => {
    const { container } = render(<p><MathText text="¿Cuánto es $2x + 4y = 20$ si $x = 2$?" /></p>);
    expect(container.querySelectorAll('.katex')).toHaveLength(2);
    expect(container.textContent).not.toContain('$');
  });

  it('leaves peso amounts as text', () => {
    const { container } = render(<p><MathText text="Si cuesta $50 y pagas con $100, ¿cuánto te dan?" /></p>);
    expect(container.querySelector('.katex')).toBeNull();
    expect(container.textContent).toBe('Si cuesta $50 y pagas con $100, ¿cuánto te dan?');
  });
});
