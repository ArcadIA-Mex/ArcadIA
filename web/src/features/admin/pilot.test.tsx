import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { api } from '@/mocks/handlers/util';
import { server } from '@/mocks/server';
import { renderApp, signIn } from '@/test/render';

const csvFile = (text: string) => new File([text], 'lista.csv', { type: 'text/csv' });

async function openImport() {
  signIn('admin@demo.mx');
  renderApp('/admin/usuarios');
  await userEvent.click(await screen.findByRole('button', { name: 'Importar CSV' }));
  return screen.findByRole('dialog', { name: 'Importar usuarios desde CSV' });
}

describe('CSV roster import (#54)', () => {
  it('previews per-row errors, checks emails with the server, and imports only valid rows', async () => {
    const requests: Array<{ dry_run: boolean; rows: unknown[] }> = [];
    server.events.on('request:start', async ({ request }) => {
      if (request.method === 'POST' && request.url.endsWith('/admin/users/import')) requests.push(await request.clone().json());
    });
    const dialog = await openImport();
    const text = [
      'nombre,apellido,email,rol,grado,grupo',
      'Lucía,Mora,lucia.mora@escuela.mx,estudiante,2° de secundaria,A',
      'Diego,Martínez,diego.martinez@demo.mx,estudiante,2° de secundaria,B',
      ',Paz,paz@escuela,estudiante,9,B',
      'Lucía,Mora,LUCIA.MORA@escuela.mx,docente,,',
    ].join('\n');
    await userEvent.upload(within(dialog).getByLabelText('Arrastra tu archivo CSV o haz clic para elegirlo'), csvFile(text));

    const table = await within(dialog).findByRole('table', { name: 'Vista previa de la importación' });
    expect(within(table).getByText('Falta nombre')).toBeInTheDocument();
    expect(within(table).getByText('Correo inválido')).toBeInTheDocument();
    expect(within(table).getByText(/^Grado inválido/)).toBeInTheDocument();
    expect(within(table).getByText('Correo repetido (fila 2)')).toBeInTheDocument();
    // Dry run: the server knows Diego already has an account.
    expect(await within(table).findByText('Ya existe una cuenta con este correo')).toBeInTheDocument();
    expect(within(dialog).getByText('4 filas · 1 listas · 3 con errores')).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Importar 1 cuentas' }));
    expect(await within(dialog).findByText('Se crearon 1 cuentas.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Descargar códigos de activación' })).toBeInTheDocument();
    expect(within(dialog).getByText('3 filas no se importaron.')).toBeInTheDocument();

    expect(requests.map((r) => [r.dry_run, r.rows.length])).toEqual([
      [true, 2],
      [false, 1],
    ]);
    server.events.removeAllListeners();
  });

  it('rejects a file without the template columns', async () => {
    const dialog = await openImport();
    await userEvent.upload(within(dialog).getByLabelText('Arrastra tu archivo CSV o haz clic para elegirlo'), csvFile('nombre,correo\nAna,ana@x.mx'));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Faltan columnas: apellido, email, rol, grado, grupo. Usa la plantilla.');
  });
});

describe('admin password reset', () => {
  it('requires 8+ matching characters, then sets the new password', async () => {
    let sent: unknown = null;
    server.use(
      http.patch(api('/admin/users/:id'), async ({ request, params }) => {
        sent = { id: params.id, ...((await request.json()) as object) };
        return HttpResponse.json({ ok: true });
      }),
    );
    signIn('admin@demo.mx');
    renderApp('/admin/usuarios');
    await userEvent.click(await screen.findByRole('button', { name: 'Restablecer contraseña de Ana Sofía Beltrán' }));
    const dialog = await screen.findByRole('dialog', { name: 'Restablecer contraseña de Ana Sofía Beltrán' });
    await userEvent.type(within(dialog).getByLabelText('Nueva contraseña'), 'corta');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Restablecer' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('La contraseña debe tener al menos 8 caracteres.');
    expect(sent).toBeNull();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Generar una' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Restablecer' }));
    expect(await screen.findByText('Contraseña restablecida. Entrégasela a Ana Sofía en persona.')).toBeInTheDocument();
    expect(sent).toMatchObject({ id: 'u-doc-2', password: expect.stringMatching(/^[A-Za-z2-9]{10}$/) });
  });
});

describe('parental consent', () => {
  it('shows each student’s status and records a received form', async () => {
    signIn('admin@demo.mx');
    renderApp('/admin/usuarios');
    await userEvent.click(await screen.findByRole('tab', { name: 'Estudiantes' }));
    const table = await screen.findByRole('table', { name: 'Usuarios de la escuela' });
    const row = (name: string) => within(table).getByRole('row', { name: new RegExp(name) });
    expect(within(row('Valeria Ortiz Ramírez')).getByText('Recibido')).toBeInTheDocument();
    expect(within(row('Emiliano Reyes Castillo')).getByText('Revocado')).toBeInTheDocument();
    expect(within(row('Ximena Cruz Flores')).getByText('Pendiente')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Formato de consentimiento' })).toHaveAttribute('href', '/admin/consentimiento');

    await userEvent.click(within(row('Ximena Cruz Flores')).getByRole('button', { name: 'Marcar consentimiento recibido de Ximena Cruz Flores' }));
    const dialog = await screen.findByRole('dialog', { name: 'Consentimiento de Ximena Cruz Flores' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Escribe el nombre de quien firmó.');
    await userEvent.type(within(dialog).getByLabelText('Nombre de quien firmó'), 'Rosa Flores Díaz');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Consentimiento registrado.')).toBeInTheDocument();
    await waitFor(() => expect(within(row('Ximena Cruz Flores')).getByText('Recibido')).toBeInTheDocument());
  });

  it('prints a consent template marked as pending legal review', async () => {
    signIn('admin@demo.mx');
    renderApp('/admin/consentimiento');
    expect(await screen.findByRole('heading', { level: 1, name: 'Formato de consentimiento para madres, padres o personas tutoras' })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('Borrador pendiente de revisión legal');
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeInTheDocument();
  });
});

describe('student privacy notice', () => {
  it('asks a new student once and records the version', async () => {
    let acked: unknown = null;
    server.events.on('request:start', async ({ request }) => {
      if (request.method === 'POST' && request.url.endsWith('/me/privacy-ack')) acked = await request.clone().json();
    });
    signIn('estudiante.nuevo@demo.mx');
    const first = renderApp('/estudiante');
    const dialog = await screen.findByRole('dialog', { name: 'Antes de empezar' });
    expect(within(dialog).getByText('Tus docentes pueden ver las preguntas que haces a los agentes.')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Lee el aviso de privacidad completo' })).toHaveAttribute('href', '/privacidad');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Entendido' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Antes de empezar' })).not.toBeInTheDocument());
    expect(acked).toEqual({ version: '2026-09-borrador' });
    first.unmount();

    renderApp('/estudiante');
    await screen.findByRole('heading', { name: /Hola, Mateo/ });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('dialog', { name: 'Antes de empezar' })).not.toBeInTheDocument();
    server.events.removeAllListeners();
  });

  it('asks again when the notice version changes', async () => {
    server.use(http.get(api('/me/privacy-ack'), () => HttpResponse.json({ version: '2025-01', acknowledged_at: 1 })));
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/trabajo');
    expect(await screen.findByRole('dialog', { name: 'Antes de empezar' })).toBeInTheDocument();
  });

  it('does not show for a student who already acknowledged it', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante');
    await screen.findByRole('heading', { name: /Hola, Valeria/ });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('dialog', { name: 'Antes de empezar' })).not.toBeInTheDocument();
  });
});
