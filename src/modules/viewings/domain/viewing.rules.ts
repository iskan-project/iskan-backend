import { type Participant } from '../../../common/participant';

export type Decision = 'ACCEPTED' | 'REJECTED' | 'CANCELLED';

export function canChange(status: string, next: Decision, at: Date, now: Date) {
  return (
    at > now &&
    (status === 'PENDING' || (status === 'ACCEPTED' && next === 'CANCELLED'))
  );
}

export function canReveal(
  actor: Participant,
  seekerId: string,
  status: string,
  available: boolean,
) {
  return (
    actor.role === 'SEEKER' &&
    actor.id === seekerId &&
    status === 'ACCEPTED' &&
    available
  );
}
