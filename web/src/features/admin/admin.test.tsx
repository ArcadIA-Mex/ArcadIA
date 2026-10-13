import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError, tokenStore } from '@/api';
import { classesAdmin } from '@/api/proposed';
import { renderApp, signIn } from '@/test/render';

describe('admin users', () => {
  it('creates a teacher and deactivates another', async () => {
    signIn('admin@demo.mx');
    renderApp('/admin/usuarios');
    const table = await screen.findByRole('table', { name: 'Usuarios de la escuela' });
    expect(within(table).getByText('Guadalupe Hernández Ríos')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Crear usuario' }));
    await userEvent.type(screen.getByLabelText('Nombre'), 'Lucía');
    await userEvent.type(screen.getByLabelText('Apellido'), 'Gómez Pardo');
    await userEvent.type(screen.getByLabelText('Correo'), 'lucia.gomez@demo.mx');
    await userEvent.type(screen.getByLabelText('Contraseña temporal'), 'temporal123');
    await userEvent.click(screen.getAllByRole('button', { name: 'Crear usuario' }).at(-1)!);
    expect(await screen.findByText('Usuario creado.')).toBeInTheDocument();
    expect(await screen.findByText('Lucía Gómez Pardo')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Desactivar Ana Sofía Beltrán' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Usuario actualizado.')).toBeInTheDocument();
  });

  it('generates invite codes', async () => {
    signIn('admin@demo.mx');
    renderApp('/admin/usuarios');
    await userEvent.click(await screen.findByRole('tab', { name: 'Códigos de acceso' }));
    await userEvent.click(screen.getByRole('button', { name: 'Generar códigos' }));
    const count = screen.getByLabelText('Cantidad (1–50)');
    await userEvent.clear(count);
    await userEvent.type(count, '3');
    await userEvent.click(screen.getAllByRole('button', { name: 'Generar códigos' }).at(-1)!);
    expect(await screen.findByText('3 códigos generados.')).toBeInTheDocument();
    expect(screen.getByText('Códigos nuevos')).toBeInTheDocument();
  });
});

describe('class manager (US-09)', () => {
  it('creates a class with a teacher', async () => {
    signIn('admin@demo.mx');
    renderApp('/admin/clases');
    await userEvent.click(await screen.findByRole('button', { name: 'Nueva clase' }));
    await userEvent.type(screen.getByLabelText('Materia'), 'Lenguajes');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Ricardo Salgado Mena' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Nueva clase' }).at(-1)!);
    expect(await screen.findByText('Clase creada.')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Clases de la escuela' });
    expect(await within(table).findByText('Lenguajes')).toBeInTheDocument();
  });

  it('requires at least one teacher', async () => {
    signIn('admin@demo.mx');
    renderApp('/admin/clases');
    await userEvent.click(await screen.findByRole('button', { name: 'Nueva clase' }));
    await userEvent.type(screen.getByLabelText('Materia'), 'Lenguajes');
    await userEvent.click(screen.getAllByRole('button', { name: 'Nueva clase' }).at(-1)!);
    expect(screen.getByRole('alert')).toHaveTextContent('Asigna al menos un docente.');
  });

  it('enrolls and removes students, and archives a class with graded work', async () => {
    signIn('admin@demo.mx');
    const { router } = renderApp('/admin/clases/c-1');
    expect(await screen.findByRole('heading', { name: 'Estudiantes (4)' })).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Buscar estudiante por nombre'), 'camila');
    await userEvent.click(await screen.findByRole('button', { name: 'Agregar Camila Jiménez Ruiz' }));
    expect(await screen.findByText('Estudiante agregado.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Estudiantes (5)' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Quitar Diego Martínez López' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar' }));
    expect(await screen.findByText('Estudiante quitado.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Eliminar clase' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Eliminar clase' }).at(-1)!);
    expect(await screen.findByText('La clase tenía trabajo publicado; se archivó.')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/clases'));
  });

  it('refuses class management to teachers (403)', async () => {
    tokenStore.set('mock.docente@demo.mx');
    const err = await classesAdmin.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(403);
  });
});

describe('prompt caps (US-08)', () => {
  it('validates and saves the school cap', async () => {
    signIn('admin@demo.mx');
    renderApp('/admin/limites');
    const cap = await screen.findByLabelText('Preguntas por estudiante al día');
    await userEvent.clear(cap);
    await userEvent.type(cap, '0');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar límites' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Los límites deben ser números enteros entre 1 y 200.');

    await userEvent.clear(cap);
    await userEvent.type(cap, '50');
    await userEvent.click(screen.getByRole('button', { name: 'Agregar excepción' }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar límites' }));
    expect(await screen.findByText('Límites guardados. Aplican en menos de un minuto.')).toBeInTheDocument();
    expect(await screen.findByText(/Último cambio: Ricardo Salgado Mena/)).toBeInTheDocument();
  });

  it('flags students at their cap', async () => {
    signIn('admin@demo.mx');
    renderApp('/admin/limites');
    const table = await screen.findByRole('table', { name: 'Uso de preguntas por estudiante hoy' });
    expect(within(table).getByText('Llegó al límite')).toBeInTheDocument();
  });
});

describe('analytics', () => {
  it('shows teacher activity and missing book content', async () => {
    signIn('admin@demo.mx');
    renderApp('/admin/analitica');
    expect(await screen.findByRole('table', { name: 'Uso de ArcadIA por docente' })).toBeInTheDocument();
    expect(await screen.findByText('Sin contenido')).toBeInTheDocument();
  });
});
