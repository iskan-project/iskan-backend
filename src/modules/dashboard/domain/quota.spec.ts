import { quota } from './quota';
it('counts review slots and never returns negative capacity', () => {
  expect(quota(3, 1)).toEqual({ active: 4, remaining: 1 });
  expect(quota(5, 1).remaining).toBe(0);
});
