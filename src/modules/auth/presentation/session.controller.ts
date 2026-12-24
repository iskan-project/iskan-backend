import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { GoogleLoginDto } from './dto/google-login.dto';
import { GoogleLoginService } from '../application/google-login.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import {
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../../../common/guards/jwt-auth.guard';
import { SessionService } from '../application/session.service';

const userFields = {
  id: {
    type: 'string',
    format: 'uuid',
    example: '67d25af5-6235-47b4-bb6f-602bcfff2144',
  },
  fullName: { type: 'string', example: 'Test User' },
  email: { type: 'string', format: 'email', example: 'user@example.com' },
  role: {
    type: 'string',
    enum: ['OWNER', 'SEEKER', 'ADMIN'],
    example: 'SEEKER',
  },
};
const tokens = {
  accessToken: { type: 'string', example: '<access-token>' },
  refreshToken: { type: 'string', example: '<refresh-token>' },
  tokenType: { type: 'string', example: 'Bearer' },
  expiresIn: {
    type: 'integer',
    example: 900,
    description: 'Remaining access token lifetime in seconds.',
  },
};
const invalidBody = {
  description: 'Invalid input or unexpected fields.',
  example: { statusCode: 400, message: ['Invalid refresh token format'] },
};
const unauthorized = {
  description: 'Invalid or expired credentials or session.',
  example: { statusCode: 401, message: 'Unauthorized' },
};

@ApiTags('Auth')
@Controller('auth')
@UseGuards(ThrottlerGuard)
@ApiTooManyRequestsResponse({ description: 'Too many requests. Retry later.' })
export class SessionController {
  constructor(
    private readonly sessions: SessionService,
    private readonly googleLogin: GoogleLoginService,
  ) {}

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Start a session for an active, verified user' })
  @ApiOkResponse({
    description: 'Session created.',
    schema: {
      type: 'object',
      properties: {
        ...tokens,
        user: { type: 'object', properties: userFields },
      },
    },
  })
  @ApiBadRequestResponse({
    ...invalidBody,
    example: { statusCode: 400, message: ['email must be an email'] },
  })
  @ApiUnauthorizedResponse({
    description: 'Login rejected.',
    example: { statusCode: 401, message: 'Invalid email or password' },
  })
  login(@Body() dto: LoginDto) {
    return this.sessions.login(dto);
  }

  @Post('google')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Sign in with a verified Google ID token' })
  @ApiOkResponse({
    description: 'Session created for the trusted Google identity.',
    schema: {
      type: 'object',
      properties: {
        ...tokens,
        user: { type: 'object', properties: userFields },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid input or missing role selection for a new account.',
  })
  @ApiUnauthorizedResponse({
    description: 'Google identity or account cannot sign in.',
  })
  @ApiServiceUnavailableResponse({
    description:
      'Google login is disabled or verification keys are unavailable.',
  })
  google(@Body() dto: GoogleLoginDto) {
    return this.googleLogin.login(dto);
  }

  @Post('refresh')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Rotate the current refresh token and issue a new access token',
  })
  @ApiOkResponse({
    description: 'Replace both stored tokens.',
    schema: { type: 'object', properties: tokens },
  })
  @ApiBadRequestResponse(invalidBody)
  @ApiUnauthorizedResponse(unauthorized)
  refresh(@Body() dto: RefreshTokenDto) {
    return this.sessions.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Revoke only the session matching the current refresh token',
  })
  @ApiNoContentResponse({
    description: 'No content, including on repeated requests.',
  })
  @ApiBadRequestResponse(invalidBody)
  logout(@Body() dto: RefreshTokenDto) {
    return this.sessions.logout(dto.refreshToken);
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Read the current account from an active session' })
  @ApiOkResponse({
    description: 'Current account.',
    schema: {
      type: 'object',
      properties: {
        ...userFields,
        avatarUrl: { type: 'string', nullable: true, format: 'uri' },
        status: { type: 'string', example: 'ACTIVE' },
        emailVerifiedAt: { type: 'string', format: 'date-time' },
        createdAt: { type: 'string', format: 'date-time' },
      },
    },
  })
  @ApiUnauthorizedResponse(unauthorized)
  me(@Req() request: AuthenticatedRequest) {
    return request.user;
  }
}
