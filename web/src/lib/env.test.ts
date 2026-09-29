import { API_URL } from './env';

it('defaults the API origin to the local backend', () => {
  expect(API_URL).toBe('http://localhost:3001');
});
