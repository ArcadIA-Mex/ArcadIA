import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nProvider } from '@/i18n';
import { Composer } from './Composer';

it('sends once when Enter or the send button is pressed twice in a row', async () => {
  // Frozen clock: both presses land inside one 300 ms window, however slow the machine.
  vi.spyOn(performance, 'now').mockReturnValue(10_000);
  const onSubmit = vi.fn();
  render(<I18nProvider locale="en"><Composer value="Explain photosynthesis" onChange={() => {}} onSubmit={onSubmit} disabled={false} /></I18nProvider>);
  await userEvent.type(screen.getByRole('textbox'), '{Enter}{Enter}');
  expect(onSubmit).toHaveBeenCalledTimes(1);
  await userEvent.dblClick(screen.getByRole('button', { name: 'Send message' }));
  expect(onSubmit).toHaveBeenCalledTimes(1);
});
