import { ProfileController } from './presentation/profile.controller';
import { ProfileService } from './application/profile.service';
import { ImageStorage } from '../listings/application/image-storage';
import { CloudinaryImageStorage } from '../listings/infrastructure/cloudinary-image.storage';
import { AccountsRepository } from './application/accounts.repository';
import { PrismaAccountsRepository } from './infrastructure/prisma-accounts.repository';
import { TokensRepository } from './application/tokens.repository';
import { PrismaTokensRepository } from './infrastructure/prisma-tokens.repository';
import { SessionsRepository } from './application/sessions.repository';
import { PrismaSessionsRepository } from './infrastructure/prisma-sessions.repository';
import { PasswordRecoveryService } from './application/password-recovery.service';
import { GoogleIdentityVerifier } from './infrastructure/google-identity.verifier';
import { GoogleLoginService } from './application/google-login.service';
import { CodeAttempts } from './application/code-attempts';
import { RecoveryController } from './presentation/recovery.controller';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { Environment } from '../../config/environment';
import { SessionController } from './presentation/session.controller';
import { SessionService } from './application/session.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RateLimitModule } from '../../common/rate-limit.module';
import { MailModule } from '../../infrastructure/mail/mail.module';
import { EmailVerificationService } from './application/email-verification.service';
import { Module } from '@nestjs/common';
import { AuthService } from './application/auth.service';
import { AuthController } from './presentation/auth.controller';
import { DatabaseModule } from '../../infrastructure/database/database.module';

@Module({
  imports: [
    DatabaseModule,
    MailModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) => ({
        secret: Buffer.from(
          config.get('JWT_ACCESS_SECRET', { infer: true }),
          'hex',
        ),
      }),
    }),
    RateLimitModule,
  ],
  providers: [
    ProfileService,
    { provide: ImageStorage, useClass: CloudinaryImageStorage },
    { provide: AccountsRepository, useClass: PrismaAccountsRepository },
    { provide: TokensRepository, useClass: PrismaTokensRepository },
    { provide: SessionsRepository, useClass: PrismaSessionsRepository },

    CodeAttempts,
    AuthService,
    EmailVerificationService,
    SessionService,
    JwtAuthGuard,
    RolesGuard,
    PasswordRecoveryService,
    GoogleIdentityVerifier,
    GoogleLoginService,
  ],
  exports: [JwtAuthGuard, RolesGuard, SessionService],
  controllers: [
    ProfileController,
    AuthController,
    SessionController,
    RecoveryController,
  ],
})
export class AuthModule {}
