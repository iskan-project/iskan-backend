import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  UseGuards,
  Req,
  Param,
  Query,
  ParseUUIDPipe,
  Header,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { Role } from '../../../generated/prisma/client';
import {
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { Page } from '../../../common/dto/page.dto';
import { InquiriesService } from '../application/inquiries.service';
import { Question, Answer } from './inquiries.dto';

@Controller()
@ApiBearerAuth()
@ApiTags('Inquiries')
@UseGuards(JwtAuthGuard, RolesGuard)
export class InquiriesController {
  constructor(private readonly service: InquiriesService) {}

  @UseGuards(ThrottlerGuard)
  @Post('listings/:id/inquiries')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.SEEKER)
  @ApiOperation({ summary: 'Ask a private question' })
  ask(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Question,
  ) {
    return this.service.ask(req.user, id, body.question);
  }

  @Get('inquiries')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.SEEKER, Role.OWNER)
  @ApiOperation({ summary: 'Read your own questions or owner inbox' })
  inquiries(@Req() req: AuthenticatedRequest, @Query() pagination: Page) {
    return this.service.inquiries(req.user, pagination);
  }

  @UseGuards(ThrottlerGuard)
  @Patch('inquiries/:id/answer')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.OWNER)
  @ApiOperation({ summary: 'Answer an inquiry once' })
  answer(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Answer,
  ) {
    return this.service.answer(req.user, id, body.answer);
  }
}
