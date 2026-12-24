import { type Participant } from '../../../common/participant';

export type Recipient = { id: string; email: string };
export type Activity = { actorId: string; targetId: string; action: string };

export type Outcome<T> = {
  result: T;
  activity: Activity;
  recipients?: Recipient[];
};

export abstract class Events {
  abstract publish(activity: Activity, recipients: Recipient[]): Promise<void>;
}

export function event<T>(
  actor: Participant,
  targetId: string,
  action: string,
  result: T,
  recipients: Recipient[] = [],
) {
  return {
    result,
    activity: { actorId: actor.id, targetId, action },
    recipients,
  };
}

export async function publishAfterCommit<T>(
  events: Events,
  pending: Promise<Outcome<T>>,
) {
  const change = await pending;
  await events.publish(change.activity, change.recipients ?? []);
  return change.result;
}
