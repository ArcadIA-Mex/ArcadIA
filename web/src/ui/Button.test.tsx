import { render, screen } from '@testing-library/react';
import { Button } from './Button';

// Native page translators detach React text nodes and replace them with wrappers.
function simulatePageTranslation(root: Element) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    const wrapper = document.createElement('font');
    wrapper.textContent = `Translated ${node.textContent}`;
    node.parentNode!.replaceChild(wrapper, node);
  }
}

it('survives translated text when loading spinners and labels change', () => {
  const { rerender } = render(<Button>Submit assignment</Button>);
  const button = screen.getByRole('button');
  simulatePageTranslation(button);
  expect(() => rerender(<Button loading>Submitting…</Button>)).not.toThrow();
  expect(button).toHaveAttribute('aria-busy', 'true');
  expect(button).toHaveTextContent('Submitting…');
  simulatePageTranslation(button);
  expect(() => rerender(<Button>Submit assignment</Button>)).not.toThrow();
  expect(button).toBeEnabled();
  expect(button).toHaveTextContent('Submit assignment');
});
