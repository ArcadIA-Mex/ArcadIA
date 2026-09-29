import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signIn } from '@/test/render';

describe('exam export', () => {
  it('opens a printable exam, and explains a blocked popup', async () => {
    const write = vi.fn();
    const open = vi.spyOn(window, 'open').mockReturnValue({ document: { write, close: vi.fn() } } as unknown as Window);
    signIn('docente@demo.mx');
    renderApp('/docente/exportar');
    await userEvent.click(await screen.findByRole('button', { name: 'Abrir para imprimir o guardar como PDF' }));
    await waitFor(() => expect(write).toHaveBeenCalled());
    expect(String(write.mock.calls[0]?.[0])).toContain('Ecuaciones lineales');

    open.mockReturnValue(null);
    await userEvent.click(screen.getByRole('button', { name: 'Abrir para imprimir o guardar como PDF' }));
    expect(await screen.findByText(/bloqueó la ventana/)).toBeInTheDocument();
    open.mockRestore();
  });
});
