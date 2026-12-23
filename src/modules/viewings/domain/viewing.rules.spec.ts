import { canChange, canReveal } from './viewing.rules';
const now = new Date(100),
  later = new Date(101);
it('locks decisions at the appointment instant', () => {
  expect(canChange('PENDING', 'ACCEPTED', now, now)).toBe(false);
  expect(canChange('ACCEPTED', 'CANCELLED', later, now)).toBe(true);
  expect(canChange('ACCEPTED', 'REJECTED', later, now)).toBe(false);
  expect(canChange('REJECTED', 'CANCELLED', later, now)).toBe(false);
});
it('requires availability, acceptance and matching seeker', () => {
  const a = { role: 'SEEKER', id: 'a' } as const;
  expect(canReveal(a, 'a', 'ACCEPTED', true)).toBe(true);
  expect(canReveal(a, 'b', 'ACCEPTED', true)).toBe(false);
  expect(canReveal(a, 'a', 'CANCELLED', true)).toBe(false);
  expect(canReveal(a, 'a', 'ACCEPTED', false)).toBe(false);
});
