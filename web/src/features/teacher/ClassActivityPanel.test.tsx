import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from '@/i18n';
import { teacher } from '@/api';
import { ClassActivityPanel } from './ClassActivityPanel';
vi.mock('@/api', () => ({ teacher: { allClassStats: vi.fn() } }));
it('aggregates cohorts once and switches classes without extra requests', async () => {
  vi.mocked(teacher.allClassStats).mockResolvedValue([{grade:7,group_name:'A',totalStudents:10,activeToday:3,promptsToday:12},{grade:8,group_name:'B',totalStudents:20,activeToday:4,promptsToday:15}]);
  const client = new QueryClient();
  const view = render(<QueryClientProvider client={client}><I18nProvider locale="en"><ClassActivityPanel classes={[{id:'a',grade:7,group_name:'A',subject:'Math'},{id:'b',grade:7,group_name:'A',subject:'Science'},{id:'c',grade:8,group_name:'B',subject:'Math'}]} /></I18nProvider></QueryClientProvider>);
  expect(await screen.findByText('30')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox'), {target:{value:'b'}});
  expect(screen.getByText('10')).toBeInTheDocument();
  expect(teacher.allClassStats).toHaveBeenCalledTimes(1);
  view.unmount(); client.clear();
});
