import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nProvider } from '@/i18n';
import { post } from '@/api/client';
import { RubricInterpreter } from './RubricInterpreter';
vi.mock('@/api/client', () => ({ post: vi.fn(), get: vi.fn(), put: vi.fn(), patch: vi.fn(), del: vi.fn() }));
afterEach(cleanup);
const plan = { version: 1 as const, source: 'Accuracy 100', maxScore: 100, mode: 'points' as const, criteria: [{id:'accuracy',label:'Accuracy',source:'Accuracy 100',maxPoints:100,levels:[]}],rules:[],questions:[] };
it('requires clarification when totals are inconsistent', async () => {
  vi.mocked(post).mockResolvedValue({...plan, criteria:[{...plan.criteria[0],maxPoints:80}]});
  const onConfirm = vi.fn();
  render(<I18nProvider locale="en"><RubricInterpreter source={plan.source} maxScore={100} value={null} onConfirm={onConfirm}/></I18nProvider>);
  await userEvent.click(screen.getByRole('button',{name:'Interpret rubric'}));
  expect(await screen.findByRole('button',{name:'Confirm interpretation'})).toBeDisabled();
  expect(onConfirm).not.toHaveBeenCalled();
});
it('shows a saved interpretation and invalidates confirmation after source changes', () => {
  const { rerender } = render(<I18nProvider locale="es"><RubricInterpreter source={plan.source} maxScore={100} value={plan} onConfirm={vi.fn()}/></I18nProvider>);
  expect(screen.getByText('Interpretación confirmada.')).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Confirmar interpretación'})).toBeDisabled();
  rerender(<I18nProvider locale="es"><RubricInterpreter source="Revised rubric" maxScore={100} value={plan} onConfirm={vi.fn()}/></I18nProvider>);
  expect(screen.queryByText('Interpretación confirmada.')).not.toBeInTheDocument();
});
