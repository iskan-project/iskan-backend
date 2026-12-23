import {
  Injectable,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { type Participant } from '../../../common/participant';
import {
  type PageSpec,
  range,
  newest,
  pageOf,
} from '../../../common/pagination';
import { lock } from '../../listings/infrastructure/listing-access';
import { event } from '../../activity/application/events';
import { type AccountsPort } from '../application/accounts.repository';

const person = {
  id: true,
  fullName: true,
  role: true,
  status: true,
  createdAt: true,
} as const;

@Injectable()
export class PrismaAccounts implements AccountsPort {
  constructor(private readonly db: PrismaService) {}

  async users(pagination: PageSpec) {
    const [items, total] = await this.db.$transaction([
      this.db.user.findMany({
        select: { ...person, email: true, emailVerifiedAt: true },
        ...range(pagination),
        orderBy: newest,
      }),
      this.db.user.count(),
    ]);
    return pageOf(items, total, pagination);
  }

  setStatus(actor: Participant, id: string, status: 'ACTIVE' | 'SUSPENDED') {
    return this.db.$transaction(async (tx) => {
      await lock(tx, id);
      const user = await tx.user.findUnique({ where: { id }, select: person });
      if (!user) throw new NotFoundException();
      if (user.role === 'ADMIN' || user.status === status)
        throw new ConflictException('Invalid account transition');
      if (status === 'SUSPENDED')
        await tx.userSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      return event(
        actor,
        id,
        'USER_' + status,
        await tx.user.update({
          where: { id },
          data: { status },
          select: person,
        }),
      );
    });
  }
}
