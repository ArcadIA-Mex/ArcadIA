import { db } from './db';
import { resetDemoState, restoreDemoState, saveDemoState } from './demo';
import { resetMocks } from './reset';

describe('demo mode state', () => {
  it('keeps mock data across a reload and resets to the seed', () => {
    db.quizzes[0]!.title = 'Quiz de la demo';
    db.materials[0]!.status = 'processing';
    saveDemoState();

    resetMocks(); // what a page reload does to the in-memory data
    expect(db.quizzes[0]!.title).not.toBe('Quiz de la demo');

    restoreDemoState();
    expect(db.quizzes[0]!.title).toBe('Quiz de la demo');
    // Jobs are not kept, so nothing can stay stuck in "processing".
    expect(db.materials[0]!.status).toBe('ready');

    resetDemoState();
    restoreDemoState();
    expect(db.quizzes[0]!.title).not.toBe('Quiz de la demo');
  });
});
