import {useState} from 'react';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {I18nProvider} from '@/i18n/I18nProvider';
import {GenerateUploadRubric} from './GenerateUploadRubric';
import {RubricInterpreter} from './RubricInterpreter';
import {RetryGrading} from './RetryGrading';
let client:QueryClient;
beforeEach(()=>{localStorage.setItem('arcadia.lang','en');client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});});
afterEach(()=>{cleanup();client.clear();vi.useRealTimers();vi.unstubAllGlobals();});
function show(children:React.ReactNode){return render(<I18nProvider><QueryClientProvider client={client}>{children}</QueryClientProvider></I18nProvider>);}
const json=(data:unknown)=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
it('clearing generated text leaves the editor empty until generation is explicitly requested',async()=>{
 const fetch=vi.fn().mockResolvedValue(json({source:'Accuracy 12.5'}));vi.stubGlobal('fetch',fetch);
 function Editor(){const [source,setSource]=useState('');return <><textarea aria-label="Criteria" value={source} onChange={e=>setSource(e.target.value)}/>{!source&&<GenerateUploadRubric instructions="Explain reasoning" maxScore={12.5} onDraft={setSource}/>}</>;}
 show(<Editor/>);
 expect(fetch).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:'Generate from instructions'}));
 await waitFor(()=>expect(screen.getByLabelText('Criteria')).toHaveValue('Accuracy 12.5'));
 fireEvent.change(screen.getByLabelText('Criteria'),{target:{value:''}});
 expect(screen.getByRole('button',{name:'Generate from instructions'})).toBeEnabled();
 expect(screen.getByLabelText('Criteria')).toHaveValue('');expect(fetch).toHaveBeenCalledTimes(1);
});
it('uncertain rubric confirmation requires checking the original',async()=>{
 const plan={version:1 as const,source:'Accuracy',maxScore:100,mode:'holistic' as const,criteria:[],rules:[],questions:[]};
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(json(plan)));
 const confirm=vi.fn();show(<RubricInterpreter source="Accuracy" maxScore={100} value={null} onConfirm={confirm} lowConfidence/>);
 fireEvent.click(screen.getByRole('button',{name:'Interpret rubric'}));
 const button=await screen.findByRole('button',{name:'Confirm interpretation'});expect(button).toBeDisabled();
 fireEvent.click(screen.getByRole('checkbox'));expect(button).toBeEnabled();fireEvent.click(button);
 await waitFor(()=>expect(confirm).toHaveBeenCalledWith(plan));
});
it('review-required OCR offers no futile retry action',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(json({submissions:[{id:'p1',released:0,state:'failed',reviewRequired:true,canRetry:false}]})));
 show(<RetryGrading assignmentId="a1" submissionId="p1"/>);
 expect(await screen.findByText(/Retrying will reuse the same text/)).toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'Retry failed grading'})).not.toBeInTheDocument();
});
it('idle polling discovers a newly queued submission',async()=>{
 vi.useFakeTimers();let calls=0;
 vi.stubGlobal('fetch',vi.fn().mockImplementation(async()=>json({submissions:++calls===1?[]:[{id:'p1',released:0,state:'queued'}]})));
 show(<RetryGrading assignmentId="a1"/>);
 await act(async()=>{await vi.advanceTimersByTimeAsync(10);});
 expect(calls).toBe(1);
 await act(async()=>{await vi.advanceTimersByTimeAsync(30010);});
 expect(calls).toBe(2);expect(screen.getByRole('status')).toHaveTextContent('Queued: 1');
});

it.each(['en','es'] as const)('localizes rubric server errors in %s',async locale=>{
 const {ApiError,messageForError}=await import('@/api/errors');
 for(const code of ['rubric_generation_invalid','rubric_too_large','rubric_file_invalid','rubric_unreadable']){
   const translated=messageForError(new ApiError('Raw server text',413,{errorCode:code}),'Fallback',locale);
   expect(translated).not.toBe('Raw server text');expect(translated).not.toBe(code);
   expect(translated).not.toBe(messageForError(new ApiError('Raw server text',413,{errorCode:code}),'Fallback',locale==='en'?'es':'en'));
 }
});
