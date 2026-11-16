import { act, renderHook } from '@testing-library/react';
import { useAllowExternal } from './useAllowExternal';

beforeEach(() => localStorage.clear());

it('reads the saved switch again once the user loads, instead of keeping the signed-out default', () => {
  localStorage.setItem('arcadia.allowExternal.student-1', '1');
  // The first render runs before the user has loaded.
  const { result, rerender } = renderHook(({ id }: { id?: string }) => useAllowExternal(id), { initialProps: {} as { id?: string } });
  expect(result.current[0]).toBe(false);
  rerender({ id: 'student-1' });
  expect(result.current[0]).toBe(true);
});

it('gives each account its own setting on a shared browser, and remembers changes per account', () => {
  localStorage.setItem('arcadia.allowExternal.student-1', '1');
  const { result, rerender } = renderHook(({ id }: { id: string }) => useAllowExternal(id), { initialProps: { id: 'student-1' } });
  expect(result.current[0]).toBe(true);
  // A second student, nothing saved: the default, not the first student's choice.
  rerender({ id: 'student-2' });
  expect(result.current[0]).toBe(false);
  act(() => result.current[1](true));
  expect(result.current[0]).toBe(true);
  expect(localStorage.getItem('arcadia.allowExternal.student-2')).toBe('1');
  // Back to the first, whose saved value is untouched.
  act(() => result.current[1](true));
  rerender({ id: 'student-1' });
  expect(result.current[0]).toBe(true);
  expect(localStorage.getItem('arcadia.allowExternal.student-1')).toBe('1');
});

it('teachers start on, and a saved choice wins over the default', () => {
  const { result, rerender } = renderHook(({ id }: { id: string }) => useAllowExternal(id, true), { initialProps: { id: 'teacher-1' } });
  expect(result.current[0]).toBe(true);
  localStorage.setItem('arcadia.allowExternal.teacher-2', '0');
  rerender({ id: 'teacher-2' });
  expect(result.current[0]).toBe(false);
});
