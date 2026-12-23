export function quota(published: number, pending: number) {
  const active = published + pending;
  return { active, remaining: Math.max(0, 5 - active) };
}
