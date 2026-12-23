import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { EmailVerificationService } from '../application/email-verification.service';
import { ResendVerificationDto } from './dto/resend-verification.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { AuthService } from '../application/auth.service';
import { RegisterDto } from './dto/register.dto';

const messageSchema = (message: string) => ({
  type: 'object' as const,
  properties: { message: { type: 'string' as const, example: message } },
});
const errorSchema = (statusCode: number, message: string) => ({
  type: 'object' as const,
  properties: {
    statusCode: { type: 'integer' as const, example: statusCode },
    message: {
      oneOf: [
        { type: 'string' as const },
        { type: 'array' as const, items: { type: 'string' as const } },
      ],
      example: message,
    },
  },
});

@ApiTags('Auth')
@UseGuards(ThrottlerGuard)
@ApiTooManyRequestsResponse({
  description: 'IP request limit reached. Try again later.',
  schema: errorSchema(429, 'ThrottlerException: Too Many Requests'),
})
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly verification: EmailVerificationService,
  ) {}

  @Post('register')
  @ApiOperation({
    summary: 'Register an owner or seeker and request email verification',
  })
  @ApiCreatedResponse({
    description:
      'Account created. If mail delivery fails, use resend after the cooldown.',
    schema: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        fullName: { type: 'string', example: 'Ahmed Ali' },
        email: {
          type: 'string',
          format: 'email',
          example: 'ahmed@example.com',
        },
        role: { type: 'string', enum: ['OWNER', 'SEEKER'] },
        status: { type: 'string', example: 'ACTIVE' },
        emailVerifiedAt: {
          type: 'string',
          format: 'date-time',
          nullable: true,
          example: null,
        },
        createdAt: { type: 'string', format: 'date-time' },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid account details or role.',
    schema: errorSchema(400, 'Invalid full name'),
  })
  @ApiConflictResponse({
    description: 'Registration conflict.',
    schema: errorSchema(409, 'Unable to register with these details'),
  })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('verify-email')
  @HttpCode(200)
  @ApiOperation({ summary: 'Confirm an email with its single-use code' })
  @ApiOkResponse({
    description: 'Email confirmed.',
    schema: messageSchema('Email verified successfully'),
  })
  @ApiBadRequestResponse({
    description:
      'Invalid input or an invalid, expired or already consumed code.',
    schema: errorSchema(400, 'Invalid or expired verification code'),
  })
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.verification.verify(dto.email, dto.token);
  }

  @Post('resend-verification')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Request another verification email after the cooldown',
  })
  @ApiOkResponse({
    description:
      'Same response for every valid email, including during cooldown.',
    schema: messageSchema('If eligible, you will receive a verification email'),
  })
  @ApiBadRequestResponse({
    description: 'Invalid email address or unexpected field.',
    schema: errorSchema(400, 'email must be an email'),
  })
  resendVerification(@Body() dto: ResendVerificationDto) {
    return this.verification.resend(dto.email);
  }
}
