import { Injectable } from '@nestjs/common';
import { Prisma, UserStatus } from '../../../generated/prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import type {
  SessionsRepository,
  ActiveSession,
  Identity,
  NewSession,
} from '../application/sessions.repository';
const eligible = { status: UserStatus.ACTIVE, emailVerifiedAt: { not: null } };
export const currentUser = {
  id: true,
  fullName: true,
  avatarUrl: true,
  email: true,
  role: true,
  status: true,
  emailVerifiedAt: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class PrismaSessionsRepository implements SessionsRepository {
  constructor(private readonly prisma: PrismaService) {}
  credentials(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        status: true,
        emailVerifiedAt: true,
        passwordHash: true,
      },
    });
  }
  start<T>(id: string, identity: Identity, issue: () => NewSession<T>) {
    return this.prisma.$transaction(async (tx) => {
      // Lock before checking credentials again so a reset cannot leave a session from an old password.
      await this.lockUser(tx, id);
      const user = await tx.user.findUnique({
        where: { id, ...eligible, ...identity },
        select: { id: true, fullName: true, email: true, role: true },
      });
      if (!user) return null;

      const { id: sid, expiresAt, tokenHash, tokens } = issue();
      await tx.userSession.create({
        data: { id: sid, userId: id, tokenHash, expiresAt },
        select: { id: true },
      });
      return { tokens, user };
    });
  }

  active(tokenHash: string) {
    return this.prisma.userSession.findUnique({
      where: {
        tokenHash,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: eligible,
      },
      select: { id: true, userId: true, expiresAt: true },
    });
  }
  rotate<T>(
    session: ActiveSession,
    tokenHash: string,
    issue: () => { tokens: T; hash: string },
  ) {
    return this.prisma.$transaction(async (tx) => {
      // Use the same lock order as password reset so a refresh cannot outlive revocation.
      await this.lockUser(tx, session.userId);
      const next = issue();
      const changed = await tx.userSession.updateMany({
        where: {
          id: session.id,
          userId: session.userId,
          tokenHash,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          user: eligible,
        },
        data: { tokenHash: next.hash },
      });
      return changed.count === 1 ? next.tokens : null;
    });
  }

  async revoke(tokenHash: string) {
    await this.prisma.userSession.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  profile(sid: string, sub: string) {
    return this.prisma.userSession.findUnique({
      where: {
        id: sid,
        userId: sub,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: eligible,
      },
      select: { user: { select: currentUser } },
    });
  }

  private async lockUser(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM \`User\` WHERE id = ${id} FOR UPDATE`;
  }
}
