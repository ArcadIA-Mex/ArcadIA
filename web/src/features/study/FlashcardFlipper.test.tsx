import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/i18n';
import { FlashcardFlipper } from './FlashcardFlipper';

const item = {
  id: 'study-1', kind: 'flashcards',
  content: { cards: [{ front: 'Uno', back: 'One', sources: [] }, { front: 'Dos', back: 'Two', sources: [] }, { front: 'Tres', back: 'Three', sources: [] }] },
} as unknown as Parameters<typeof FlashcardFlipper>[0]['item'];

it('reveals the next card at once after "I know it": each card has its own buttons, not a recycled throttled one', async () => {
  // Frozen clock: every click below lands inside one 300 ms window.
  vi.spyOn(performance, 'now').mockReturnValue(10_000);
  render(<QueryClientProvider client={new QueryClient()}><I18nProvider locale="es"><FlashcardFlipper item={item} /></I18nProvider></QueryClientProvider>);
  await userEvent.click(screen.getByRole('button', { name: 'Ver respuesta' }));
  expect(screen.getByText('One')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Me la sé' }));
  expect(screen.getByText('Dos')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Ver respuesta' }));
  expect(screen.getByText('Two')).toBeInTheDocument();
});
