import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button } from './Button';
import { TextField } from './TextField';
import { TextArea } from './TextArea';
import { IconButton } from './IconButton';
import { Select } from './Select';

it('blocks actions while loading and preserves the accessible label', async () => {
  const onClick = vi.fn();
  render(<Button loading onClick={onClick}>Guardar</Button>);
  const button = screen.getByRole('button', { name: 'Guardar' });
  expect(button).toBeDisabled();
  expect(button).toHaveAttribute('aria-busy', 'true');
  await userEvent.click(button);
  expect(onClick).not.toHaveBeenCalled();
});

it('reveals a password without losing its value or submitting the form', async () => {
  const submit = vi.fn(event => event.preventDefault());
  render(<form onSubmit={submit}><TextField label="Contraseña" type="password" defaultValue="example-only" /></form>);
  const input = screen.getByLabelText('Contraseña');
  await userEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
  expect(input).toHaveAttribute('type', 'text');
  expect(input).toHaveValue('example-only');
  expect(submit).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Ocultar contraseña' }));
  expect(input).toHaveAttribute('type', 'password');
});

it('associates field errors without discarding external descriptions', () => {
  render(<><p id="context">Contexto</p><TextField label="Nombre" error="Obligatorio" aria-describedby="context" /><TextArea label="Comentario" error="Muy corto" aria-describedby="context" /></>);
  expect(screen.getByLabelText('Nombre')).toHaveAccessibleDescription('Contexto Obligatorio');
  expect(screen.getByLabelText('Nombre')).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText('Comentario')).toHaveAccessibleDescription('Contexto Muy corto');
});

it('disables the reveal control with a disabled password field', () => {
  render(<TextField label="Contraseña" type="password" disabled />);
  expect(screen.getByRole('button', { name: 'Mostrar contraseña' })).toBeDisabled();
});

it('uses icon buttons as non-submit controls by default', async () => {
  const submit = vi.fn(event => event.preventDefault());
  const click = vi.fn();
  render(<form onSubmit={submit}><IconButton label="Abrir menú" onClick={click}>☰</IconButton></form>);
  await userEvent.click(screen.getByRole('button', { name: 'Abrir menú' }));
  expect(click).toHaveBeenCalledOnce();
  expect(submit).not.toHaveBeenCalled();
});

it('supports selecting an option with an associated validation message', async () => {
  render(<Select label="Nivel" error="Confirma el nivel" options={[{ value: '', label: 'Selecciona' }, { value: 'secundaria', label: 'Secundaria' }]} />);
  const select = screen.getByRole('combobox', { name: 'Nivel' });
  expect(select).toHaveAccessibleDescription('Confirma el nivel');
  await userEvent.selectOptions(select, 'secundaria');
  expect(select).toHaveValue('secundaria');
});
