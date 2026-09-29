import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEMO_INVITE_CODE, DEMO_PASSWORD } from '@/mocks/data';
import { renderApp, signIn } from '@/test/render';

describe('login', () => {
  it('logs in and lands on the role home', async () => {
    const { router } = renderApp('/ingresar');
    await userEvent.type(await screen.findByTestId('login-email'), 'docente@demo.mx');
    await userEvent.type(screen.getByTestId('login-password'), DEMO_PASSWORD);
    await userEvent.click(screen.getByTestId('login-submit'));
    expect(await screen.findByRole('heading', { name: 'Hola, Guadalupe' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/docente');
    expect(window.localStorage.getItem('arcadia.token')).toBe('mock.docente@demo.mx');
  });

  it('returns to the requested page after login', async () => {
    const { router } = renderApp('/ingresar?next=%2Fdocente%2Fcuenta');
    await userEvent.type(await screen.findByTestId('login-email'), 'docente@demo.mx');
    await userEvent.type(screen.getByTestId('login-password'), DEMO_PASSWORD);
    await userEvent.click(screen.getByTestId('login-submit'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/docente/cuenta'));
  });

  it('shows the server error for bad credentials', async () => {
    renderApp('/ingresar');
    await userEvent.type(await screen.findByTestId('login-email'), 'docente@demo.mx');
    await userEvent.type(screen.getByTestId('login-password'), 'incorrecta');
    await userEvent.click(screen.getByTestId('login-submit'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Credenciales incorrectas');
  });

  it('requires both fields', async () => {
    renderApp('/ingresar');
    await userEvent.click(await screen.findByTestId('login-submit'));
    expect(screen.getByRole('alert')).toHaveTextContent('Completa tu correo y contraseña.');
  });

  it('explains password recovery instead of faking it', async () => {
    renderApp('/ingresar');
    await userEvent.click(await screen.findByRole('button', { name: '¿Olvidaste tu contraseña?' }));
    // Matches the admin's "Restablecer contraseña" action on the Users page.
    expect(await screen.findByText(/use «Restablecer contraseña» en tu cuenta/)).toBeInTheDocument();
  });
});

describe('registration', () => {
  async function fill(password: string, code = DEMO_INVITE_CODE) {
    await userEvent.type(await screen.findByLabelText('Código de acceso'), code);
    await userEvent.type(screen.getByLabelText('Nombre'), 'Mariana');
    await userEvent.type(screen.getByLabelText('Apellido'), 'López');
    await userEvent.type(screen.getByLabelText('Correo electrónico'), 'mariana@demo.mx');
    await userEvent.type(screen.getByLabelText('Contraseña'), password);
    await userEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));
  }

  it('creates the account with an invite code', async () => {
    const { router } = renderApp('/registro');
    await fill('segura123');
    expect(await screen.findByRole('heading', { name: 'Hola, Mariana' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/estudiante');
  });

  it('rejects short passwords before calling the API', async () => {
    renderApp('/registro');
    await fill('corta');
    expect(screen.getByText('La contraseña debe tener al menos 8 caracteres.')).toBeInTheDocument();
  });

  it('shows an invalid code error', async () => {
    renderApp('/registro');
    await fill('segura123', 'ARC-NOPE');
    expect(await screen.findByRole('alert')).toHaveTextContent('Código de acceso inválido o expirado');
  });
});

describe('account', () => {
  it('changes the password', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/cuenta');
    await userEvent.type(await screen.findByLabelText('Contraseña actual'), DEMO_PASSWORD);
    await userEvent.type(screen.getByLabelText('Nueva contraseña'), 'nuevaClave1');
    await userEvent.type(screen.getByLabelText('Confirma la nueva contraseña'), 'nuevaClave1');
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar contraseña' }));
    expect(await screen.findByText('Tu contraseña se actualizó.')).toBeInTheDocument();
  });

  it('catches mismatched passwords', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/cuenta');
    await userEvent.type(await screen.findByLabelText('Contraseña actual'), DEMO_PASSWORD);
    await userEvent.type(screen.getByLabelText('Nueva contraseña'), 'nuevaClave1');
    await userEvent.type(screen.getByLabelText('Confirma la nueva contraseña'), 'otraClave2');
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar contraseña' }));
    expect(screen.getByText('Las contraseñas no coinciden.')).toBeInTheDocument();
  });

  it('logs out after confirming', async () => {
    signIn('estudiante@demo.mx');
    const { router } = renderApp('/estudiante/cuenta');
    await userEvent.click((await screen.findAllByRole('button', { name: 'Cerrar sesión' }))[0]!);
    const dialogButtons = await screen.findAllByRole('button', { name: 'Cerrar sesión' });
    await userEvent.click(dialogButtons[dialogButtons.length - 1]!);
    await waitFor(() => expect(router.state.location.pathname).toBe('/ingresar'));
    expect(window.localStorage.getItem('arcadia.token')).toBeNull();
  });
});
