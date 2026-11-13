import { db } from './db';
import { resetDemoState, restoreDemoState, saveDemoState } from './demo';
import { resetMocks } from './reset';
import { newId } from './handlers/util';

describe('demo mode state', () => {
  it('keeps mock data across a reload and resets to the seed', () => {
    db.quizzes[0]!.title = 'Quiz de la demo';
    saveDemoState();

    resetMocks(); // what a page reload does to the in-memory data
    expect(db.quizzes[0]!.title).not.toBe('Quiz de la demo');

    restoreDemoState();
    expect(db.quizzes[0]!.title).toBe('Quiz de la demo');

    resetDemoState();
    restoreDemoState();
    expect(db.quizzes[0]!.title).not.toBe('Quiz de la demo');
  });

  it('never reuses an id that restored data already holds', () => {
    db.drafts.push({ ...db.drafts[0]!, id: 'draft-987654' });
    saveDemoState();
    resetMocks();
    restoreDemoState();
    expect(Number(newId('turn').split('-')[1])).toBeGreaterThan(987654);
    resetDemoState();
  });
});
