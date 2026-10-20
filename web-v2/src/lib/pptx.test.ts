import { exportPptx } from './pptx';
import { downloadBlob } from './download';
vi.mock('./download',()=>({downloadBlob:vi.fn()}));
it('creates a PowerPoint archive for text slides with the patched dependencies',async()=>{
  await exportPptx({filename:'test.pptx',title:'Lesson',subtitle:'Class',slides:[{title:'One',bullets:['First point'],notes:'Teacher note'}]});
  expect(downloadBlob).toHaveBeenCalledOnce();
  const [name,blob]=vi.mocked(downloadBlob).mock.calls[0]!;
  expect(name).toBe('test.pptx');expect(blob.size).toBeGreaterThan(1000);
});
