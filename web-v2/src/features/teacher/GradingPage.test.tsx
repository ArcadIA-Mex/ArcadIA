import type { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { I18nProvider } from '@/i18n';
import { GradingPage } from './GradingPage';

vi.mock('@/features/site/SiteLayout', () => ({ SiteLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

function show(locale: 'en' | 'es' = 'en') {
  render(<I18nProvider locale={locale}><MemoryRouter><GradingPage /></MemoryRouter></I18nProvider>);
}

it('selects, replaces and removes a rubric without a network request', () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  show();
  const input = screen.getByLabelText('Choose PDF');
  fireEvent.change(input, { target: { files: [new File(['pdf'], 'rubric.pdf', { type: 'application/pdf' })] } });
  expect(screen.getByText('rubric.pdf')).toBeInTheDocument();
  fireEvent.change(input, { target: { files: [new File(['pdf'], 'updated.pdf', { type: 'application/pdf' })] } });
  expect(screen.queryByText('rubric.pdf')).not.toBeInTheDocument();
  expect(screen.getByText('updated.pdf')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Remove file' }));
  expect(screen.queryByText('updated.pdf')).not.toBeInTheDocument();
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});

it('accepts a dropped PDF and preserves it when an invalid file is dropped', () => {
  show('es');
  const zone = screen.getByText('Arrastra tu rúbrica aquí').parentElement!;
  fireEvent.drop(zone, { dataTransfer: { files: [new File(['pdf'], 'criterios.pdf', { type: 'application/pdf' })] } });
  expect(screen.getByText('criterios.pdf')).toBeInTheDocument();
  fireEvent.drop(zone, { dataTransfer: { files: [new File(['text'], 'notes.txt', { type: 'text/plain' })] } });
  expect(screen.getByRole('alert')).toHaveTextContent('Selecciona un solo archivo PDF');
  expect(screen.getByText('criterios.pdf')).toBeInTheDocument();
});
