import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button } from './Button';
import { useThrottledCallback } from './useThrottledCallback';
import { TextField } from './TextField';
import { TextArea } from './TextArea';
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

describe('click throttle', () => {
  // A frozen clock the tests move by hand, so the 299/301 ms edges are exact.
  let now = 1_000_000;
  beforeEach(() => { now = 1_000_000; vi.spyOn(performance, 'now').mockImplementation(() => now); });

  it('ignores a second click within 300 ms and accepts one after', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Publicar</Button>);
    const button = screen.getByRole('button', { name: 'Publicar' });
    await userEvent.dblClick(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    now += 299;
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    now += 301;
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('keeps a double-clicked submit button from sending its form twice', async () => {
    const submit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(<form onSubmit={submit}><Button type="submit">Enviar</Button></form>);
    await userEvent.dblClick(screen.getByRole('button', { name: 'Enviar' }));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('can be turned off', async () => {
    const onClick = vi.fn();
    render(<Button throttleMs={0} onClick={onClick}>Siguiente</Button>);
    await userEvent.dblClick(screen.getByRole('button', { name: 'Siguiente' }));
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('runs once while Enter is held down, even past the throttle window', () => {
    const onClick = vi.fn();
    const onKeyDown = vi.fn();
    render(<Button onClick={onClick} onKeyDown={onKeyDown}>Guardar</Button>);
    const button = screen.getByRole('button', { name: 'Guardar' });
    const first = fireEvent.keyDown(button, { key: 'Enter' });
    now += 600;
    const repeat = fireEvent.keyDown(button, { key: 'Enter', repeat: true });
    // A browser turns an un-prevented Enter keydown into a click; the repeat is prevented.
    expect([first, repeat]).toEqual([true, false]);
    expect(onKeyDown).toHaveBeenCalledTimes(2);
  });

  it('throttles raw buttons and keyboard shortcuts through useThrottledCallback', () => {
    const fn = vi.fn();
    const { result } = renderHook(() => useThrottledCallback(fn));
    result.current('a'); result.current('b');
    expect(fn.mock.calls).toEqual([['a']]);
    now += 300;
    result.current('c');
    expect(fn.mock.calls).toEqual([['a'], ['c']]);
  });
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


it('supports selecting an option with an associated validation message', async () => {
  render(<Select label="Nivel" error="Confirma el nivel" options={[{ value: '', label: 'Selecciona' }, { value: 'secundaria', label: 'Secundaria' }]} />);
  const select = screen.getByRole('combobox', { name: 'Nivel' });
  expect(select).toHaveAccessibleDescription('Confirma el nivel');
  await userEvent.selectOptions(select, 'secundaria');
  expect(select).toHaveValue('secundaria');
});
