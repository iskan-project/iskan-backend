import {
  Injectable,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { EmailVerificationService } from './email-verification.service';
import { hashPassword } from '../domain/password';
import { AccountsRepository } from './accounts.repository';
import { RegisterDto } from '../presentation/dto/register.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly accounts: AccountsRepository,
    private readonly verification: EmailVerificationService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const fullName = dto.fullName.trim();

    if (fullName.length < 2) {
      throw new BadRequestException('Invalid full name');
    }

    const passwordHash = await hashPassword(dto.password);

    const issued = this.verification.issue();
    const user = await this.accounts.register({
      fullName,
      email,
      passwordHash,
      role: dto.role,
      verification: issued.record,
    });
    if (!user)
      throw new ConflictException('Unable to register with these details');
    await this.verification.deliver(user.email, issued);
    return user;
  }
}
