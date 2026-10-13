import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signIn } from '@/test/render';

const file = (name: string, type = 'application/pdf') => new File(['contenido de prueba'], name, { type });

describe('class notes', () => {
  it('autosaves notes and attaches a file', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/notas');
    await userEvent.type(await screen.findByLabelText('Notas del día'), 'Hoy vimos la balanza.');
    expect(await screen.findByText('Guardado', {}, { timeout: 3000 })).toBeInTheDocument();
    await userEvent.upload(screen.getByLabelText('Adjuntar archivo'), file('ejercicios.pdf'));
    expect(await screen.findByText('Archivo adjuntado.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Descargar ejercicios.pdf' })).toBeInTheDocument();
  });
});
