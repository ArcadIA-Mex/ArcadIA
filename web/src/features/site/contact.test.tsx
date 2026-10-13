import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { api } from '@/mocks/handlers/util';
import { server } from '@/mocks/server';
import { renderApp } from '@/test/render';

async function sendForm() {
  renderApp('/contacto');
  await userEvent.type(await screen.findByLabelText('Nombre'), 'Laura Pérez');
  await userEvent.type(screen.getByLabelText('Correo electrónico'), 'laura@escuela.mx');
  await userEvent.type(screen.getByLabelText('Escuela'), 'Secundaria 12');
  await userEvent.type(screen.getByLabelText('Mensaje'), 'Somos 300 estudiantes.');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));
}

describe('contact form', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('sends through the proposed endpoint', async () => {
    await sendForm();
    expect(await screen.findByText('¡Gracias! Te contactaremos pronto.')).toBeInTheDocument();
  });

  it('offers a prefilled email when the endpoint fails and an address is configured', async () => {
    vi.stubEnv('PUBLIC_CONTACT_EMAIL', 'escuelas@arcadia.example');
    server.use(http.post(api('/public/contact'), () => HttpResponse.json({ error: 'No existe' }, { status: 404 })));
    await sendForm();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No pudimos enviar tu mensaje desde aquí.');
    const link = screen.getByRole('link', { name: 'Escríbenos por correo a escuelas@arcadia.example' });
    const href = link.getAttribute('href')!;
    expect(href.startsWith('mailto:escuelas@arcadia.example?subject=')).toBe(true);
    expect(decodeURIComponent(href)).toContain('Somos 300 estudiantes.');
  });

  it('shows only the error when no address is configured', async () => {
    vi.stubEnv('PUBLIC_CONTACT_EMAIL', '');
    server.use(http.post(api('/public/contact'), () => HttpResponse.json({ error: 'No existe' }, { status: 404 })));
    await sendForm();
    expect(await screen.findByRole('alert')).toHaveTextContent('No existe');
    expect(screen.queryByRole('link', { name: /Escríbenos por correo/ })).not.toBeInTheDocument();
  });
});
