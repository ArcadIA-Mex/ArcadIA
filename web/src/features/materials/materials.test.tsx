import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { enableFeatures, renderApp, signIn } from '@/test/render';

const file = (name: string, type = 'application/pdf') => new File(['contenido de prueba'], name, { type });

describe('teacher materials (US-04)', () => {
  beforeEach(() => enableFeatures('materials'));
  it('uploads a tagged material, searches it, and respects the quota', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/materiales');
    expect(await screen.findByText('Presentación: despejar ecuaciones')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Subir material' }));
    await userEvent.upload(screen.getByLabelText('Elegir archivo'), file('guia-celula.pdf'));
    await userEvent.click(screen.getByRole('button', { name: 'Subir y procesar' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Elige al menos una clase.');
    await userEvent.click(screen.getByRole('checkbox', { name: /2° de secundaria · Grupo B/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Subir y procesar' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Elige la unidad del currículo antes de guardar.');
    await userEvent.click(await screen.findByRole('button', { name: /La célula/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Subir y procesar' }));
    expect(await screen.findByText('Material subido. Lo estamos procesando.')).toBeInTheDocument();
    expect(await screen.findByText('guia-celula')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Buscar en mis materiales'), 'recetas');
    expect(await screen.findByText('Ejercicios de proporcionalidad')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Presentación: despejar ecuaciones')).not.toBeInTheDocument());
  });
});
