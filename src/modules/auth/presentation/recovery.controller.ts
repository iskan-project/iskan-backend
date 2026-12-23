import {
  Body,
  Controller,
  Header,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { PasswordRecoveryService } from '../application/password-recovery.service';

@ApiTags('Auth')
@Controller('auth')
@UseGuards(ThrottlerGuard)
@ApiTooManyRequestsResponse({ description: 'Too many requests. Retry later.' })
export class RecoveryController {
  constructor(private readonly recovery: PasswordRecoveryService) {}

  @Post('forgot-password')
  @HttpCode(200)
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Request a one-time password recovery code' })
  @ApiOkResponse({
    description: 'Same response for eligible and ineligible accounts.',
    schema: {
      example: {
        message:
          'إذا كان لديك حساب بكلمة مرور، راجع بريدك. إذا سجلت عبر Google، استخدمه للدخول. إذا لم يكن لديك حساب، سجّل أولًا.',
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid email or request body.',
    schema: {
      example: { statusCode: 400, message: ['email must be an email'] },
    },
  })
  requestReset(@Body() dto: ForgotPasswordDto) {
    return this.recovery.requestReset(dto.email);
  }

  @Post('reset-password')
  @HttpCode(204)
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Change the password with a recovery code and revoke all previous sessions',
  })
  @ApiNoContentResponse({ description: 'Password changed. Sign in again.' })
  @ApiBadRequestResponse({
    description:
      'Invalid input, rejected password policy, or invalid, expired or used reset code.',
    schema: {
      example: {
        statusCode: 400,
        message: 'Invalid or expired password reset token',
      },
    },
  })
  reset(@Body() dto: ResetPasswordDto) {
    return this.recovery.reset(dto.email, dto.token, dto.newPassword);
  }
}
