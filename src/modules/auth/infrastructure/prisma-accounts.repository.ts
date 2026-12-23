import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';

import type {
  AccountsRepository,
  Registration,
} from '../application/accounts.repository';
import type { PublicRole } from '../presentation/dto/google-login.dto';
import type { GoogleIdentity } from './google-identity.verifier';

async function insertUnique<T>(query: Promise<T>): Promise<T | null> {
  try {
    return await query;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    )
      return null;
    throw error;
  }
}
@Injectable()
export class PrismaAccountsRepository implements AccountsRepository {
  constructor(private readonly prisma: PrismaService) {}

  register({
    email,
    fullName,
    passwordHash,
    role,
    verification,
  }: Registration) {
    return insertUnique(
      this.prisma.user.create({
        data: {
          email,
          fullName,
          passwordHash,
          role,
          authTokens: { create: verification },
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
          status: true,
          emailVerifiedAt: true,
          createdAt: true,
        },
      }),
    );
  }

  bySubject(subject: string) {
    return this.prisma.user.findUnique({
      where: { googleId: subject },
      select: { id: true, googleId: true },
    });
  }

  async emailExists(email: string) {
    return Boolean(
      await this.prisma.user.findUnique({
        where: { email },
        select: { id: true },
      }),
    );
  }

  createGoogle(identity: GoogleIdentity, role: PublicRole) {
    return insertUnique(
      this.prisma.user.create({
        data: {
          googleId: identity.subject,
          email: identity.email,
          fullName: identity.fullName,
          role,
          emailVerifiedAt: new Date(),
        },
        select: { id: true, googleId: true },
      }),
    );
  }
}
