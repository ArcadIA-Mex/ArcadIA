import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { groundedOnly } from '@/features/grounding/grounding';
import { db } from '@/mocks/db';
import { enableFeatures, renderApp, signIn } from '@/test/render';

describe('slide decks (TCH-07, TCH-09)', () => {
  beforeEach(() => enableFeatures('slides'));

  it('generates a deck from a teacher file, hides the ungrounded slide, regenerates it and exports', async () => {
    const createObjectURL = vi.fn(() => 'blob:deck');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    signIn('docente@demo.mx');
    const { router } = renderApp('/docente/presentaciones');
    expect(await screen.findByText('Aún no has generado presentaciones')).toBeInTheDocument();
    await screen.findByRole('option', { name: /Presentación: despejar ecuaciones/ });
    await userEvent.selectOptions(screen.getByLabelText('Fuente'), 'm-1');
    await userEvent.click(screen.getByRole('button', { name: /Despejar una incógnita/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Generar presentación' }));

    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/docente\/presentaciones\/deck-/));
    const slides = await screen.findAllByRole('listitem', { name: /^Diapositiva \d+$/ });
    expect(slides).toHaveLength(8);
    expect(within(slides[0]!).getByText('Presentación: despejar ecuaciones, pág. 1')).toBeInTheDocument();

    const flagged = within(slides[3]!).getByRole('note', { name: 'Diapositiva 4 sin fuente' });
    expect(within(slides[3]!).queryByLabelText('Título (4)')).not.toBeInTheDocument();
    expect(screen.getByText('Bloques sin fuente que no se exportarán: 1.')).toBeInTheDocument();
    await userEvent.click(within(flagged).getByRole('button', { name: 'Regenerar' }));
    expect(await within(slides[3]!).findByLabelText('Título (4)')).toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();

    const title = screen.getByLabelText('Título de la presentación');
    await userEvent.clear(title);
    await userEvent.type(title, 'Ecuaciones: clase 1');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Presentación guardada.')).toBeInTheDocument();
    expect(db.decks[0]?.title).toBe('Ecuaciones: clase 1');
    expect(groundedOnly(db.decks[0]!.slides)).toHaveLength(8);

    await userEvent.click(screen.getByRole('button', { name: 'Exportar a PowerPoint' }));
    await waitFor(() => expect(createObjectURL).toHaveBeenCalled(), { timeout: 15_000 });
  }, 30_000);

  it('requires a unit', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/presentaciones');
    await userEvent.click(await screen.findByRole('button', { name: 'Generar presentación' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Elige la unidad.');
  });

  it('is Próximamente for pilot schools by default', async () => {
    enableFeatures('materials');
    signIn('docente@demo.mx');
    renderApp('/docente/presentaciones');
    expect(await screen.findByRole('heading', { name: 'Presentaciones', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Me interesa' })).toBeInTheDocument();
  });
});

describe('groundedOnly', () => {
  it('drops blocks with no source', () => {
    const src = [{ libro: 'Libro', pagina: 1 }];
    expect(groundedOnly([{ sources: src }, { sources: [] }, { sources: src }])).toHaveLength(2);
  });
});
