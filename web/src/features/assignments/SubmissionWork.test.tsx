import { render, screen } from '@testing-library/react';
import { I18nProvider } from '@/i18n';
import type { AssignmentSubmissionsResponse } from '@/api';
import { SubmissionWork } from './ReviewPage';
vi.mock('@/features/work/SubmissionPreview', () => ({ SubmissionPreview: ({filename}:{filename:string}) => <div data-testid="file-preview">{filename}</div> }));
const assignment: AssignmentSubmissionsResponse['assignment'] = { id:'a1',title:'Task',subject:'Math',grade:7,group_name:'A',instructions:'Answer',due_at:null,max_score:10,rubric:null,assignment_type:'qa', questions:[{text:'Which number?',options:['One','Two']},{text:'Explain'}] };
const submission = { id:'s1', filename:'work.pdf',content:JSON.stringify({answers:['Two','']}) } as AssignmentSubmissionsResponse['submissions'][number];
it('shows questions, options, answers, and missing-answer labels for Q&A work', () => {
  render(<I18nProvider locale="en"><SubmissionWork assignment={assignment} submission={submission} /></I18nProvider>);
  expect(screen.getByText('Which number?')).toBeInTheDocument();
  expect(screen.getByText('No answer')).toBeInTheDocument();
  expect(screen.queryByTestId('file-preview')).not.toBeInTheDocument();
});
it('shows the uploaded file and student comment for upload work', () => {
  render(<I18nProvider locale="en"><SubmissionWork assignment={{...assignment,assignment_type:'upload'}} submission={{...submission,content:'My comment'}} /></I18nProvider>);
  expect(screen.getByTestId('file-preview')).toHaveTextContent('work.pdf');
  expect(screen.getByText('My comment')).toBeInTheDocument();
  expect(screen.queryByText('Which number?')).not.toBeInTheDocument();
});
