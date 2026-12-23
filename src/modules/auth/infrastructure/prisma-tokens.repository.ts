import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';

import { BadRequestException } from '@nestjs/common';
import { AuthTokenPurpose, UserStatus } from '../../../generated/prisma/client';
import type {
  Candidate,
  IssueCode,
  TokensRepository,
} from '../application/tokens.repository';
const invalidVerification = () =>
  new BadRequestException('Invalid or expired verification code');

const invalidReset = () =>
  new BadRequestException('Invalid or expired password reset token');

const maxCodesPerHour = 3;
const hourMs = 60 * 60 * 1000;

@Injectable()
export class PrismaTokensRepository implements TokensRepository {
  constructor(private readonly prisma: PrismaService) {}

  current(email: string, purpose: AuthTokenPurpose) {
    return this.prisma.authToken.findFirst({
      where: {
        user: { email, status: UserStatus.ACTIVE },
        purpose,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, expiresAt: true },
    });
  }

  async verify(hash: string) {
    const purpose = AuthTokenPurpose.EMAIL_VERIFICATION;
    const candidate = await this.prisma.authToken.findUnique({
      where: { tokenHash: hash, purpose, usedAt: null },
      select: { id: true, userId: true },
    });
    if (!candidate) throw invalidVerification();

    await this.prisma.$transaction(async (tx) => {
      // Both operations lock the user first. A failed claim rolls back the user update.
      const user = await tx.user.updateMany({
        where: {
          id: candidate.userId,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: null,
        },
        data: { emailVerifiedAt: new Date() },
      });
      if (user.count !== 1) throw invalidVerification();
      const now = new Date();
      const claim = await tx.authToken.updateMany({
        where: {
          id: candidate.id,
          userId: candidate.userId,
          tokenHash: hash,
          purpose,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });
      if (claim.count !== 1) throw invalidVerification();
    });
  }

  findReset(hash: string) {
    const purpose = AuthTokenPurpose.PASSWORD_RESET;
    return this.prisma.authToken.findUnique({
      where: {
        tokenHash: hash,
        purpose,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true, userId: true },
    });
  }

  reset(candidate: Candidate, hash: string, passwordHash: string) {
    const purpose = AuthTokenPurpose.PASSWORD_RESET;
    return this.prisma.$transaction(async (tx) => {
      const user = await this.lockAccount(
        tx,
        Prisma.sql`id = ${candidate.userId}`,
      );
      if (!user) throw invalidReset();
      const now = new Date();
      const scope = { userId: user.id, purpose, usedAt: null };
      const consumed = await tx.authToken.updateMany({
        where: {
          ...scope,
          id: candidate.id,
          tokenHash: hash,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) throw invalidReset();

      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash },
        select: { id: true },
      });
      await tx.authToken.updateMany({ where: scope, data: { usedAt: now } });
      await tx.userSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
      return user.email;
    });
  }

  resend(email: string, cooldown: number, issue: IssueCode) {
    return this.replace(
      email,
      AuthTokenPurpose.EMAIL_VERIFICATION,
      cooldown,
      issue,
    );
  }

  requestReset(email: string, cooldown: number, issue: IssueCode) {
    return this.replace(
      email,
      AuthTokenPurpose.PASSWORD_RESET,
      cooldown,
      issue,
    );
  }

  private replace(
    email: string,
    purpose: AuthTokenPurpose,
    cooldown: number,
    issue: IssueCode,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const user =
        purpose === AuthTokenPurpose.PASSWORD_RESET
          ? await this.lockAccount(tx, Prisma.sql`email = ${email}`)
          : (
              await tx.$queryRaw<{ id: string; email: string }[]>`
        SELECT id, email FROM \`User\`
        WHERE email = ${email} AND status = 'ACTIVE' AND emailVerifiedAt IS NULL
        FOR UPDATE`
            )[0];
      if (!user) return;
      const now = new Date();
      const scope = { userId: user.id, purpose };
      const recent = await tx.authToken.findFirst({
        where: {
          ...scope,
          createdAt: { gt: new Date(now.getTime() - cooldown) },
        },
        select: { id: true },
      });
      if (recent) return;

      // Count even consumed and replaced codes while holding the account lock.
      const issued = await tx.authToken.count({
        where: {
          ...scope,
          createdAt: { gt: new Date(now.getTime() - hourMs) },
        },
      });
      if (issued >= maxCodesPerHour) return;

      const next = issue(now);
      await tx.authToken.updateMany({
        where: { ...scope, usedAt: null },
        data: { usedAt: now },
      });
      await tx.authToken.create({ data: { userId: user.id, ...next.record } });
      return { email: user.email, next };
    });
  }

  private async lockAccount(tx: Prisma.TransactionClient, key: Prisma.Sql) {
    // Recovery and session creation acquire the user row before touching tokens or sessions.
    const [account] = await tx.$queryRaw<{ id: string; email: string }[]>`
      SELECT id, email FROM \`User\` WHERE ${key}
      AND status = 'ACTIVE' AND emailVerifiedAt IS NOT NULL
      AND passwordHash IS NOT NULL FOR UPDATE`;
    return account;
  }
}
