import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmProvider, useConfirm } from './Dialog';
import { TextField } from './TextField';
import { ToastProvider, useToast } from './Toast';

describe('TextField', () => {
  it('links the label and toggles password visibility', async () => {
    render(<TextField label="Contraseña" type="password" />);
    const input = screen.getByLabelText('Contraseña');
    expect(input).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
    expect(input).toHaveAttribute('type', 'text');
  });

  it('announces errors', () => {
    render(<TextField label="Correo" error="Correo inválido" />);
    expect(screen.getByLabelText('Correo')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Correo inválido');
  });
});

function ConfirmHarness({ onResult }: { onResult: (ok: boolean) => void }) {
  const confirm = useConfirm();
  return <button onClick={async () => onResult(await confirm({ title: '¿Eliminar tarea?' }))}>abrir</button>;
}

describe('useConfirm', () => {
  it.each([
    ['Confirmar', true],
    ['Cancelar', false],
  ])('resolves when "%s" is clicked', async (label, expected) => {
    const onResult = vi.fn();
    render(
      <ConfirmProvider defaultLabels={{ confirm: 'Confirmar', cancel: 'Cancelar' }}>
        <ConfirmHarness onResult={onResult} />
      </ConfirmProvider>,
    );
    await userEvent.click(screen.getByText('abrir'));
    expect(await screen.findByText('¿Eliminar tarea?')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: label }));
    expect(onResult).toHaveBeenCalledWith(expected);
  });
});

function ToastHarness() {
  const toast = useToast();
  return <button onClick={() => toast.error('No se pudo publicar.')}>fallar</button>;
}

describe('useToast', () => {
  it('shows an error message as an alert', async () => {
    render(
      <ToastProvider closeLabel="Cerrar">
        <ToastHarness />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByText('fallar'));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo publicar.');
  });
});
