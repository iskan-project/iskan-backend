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
import { ReportsService } from '../application/reports.service';

import { Reason, Review } from './reports.dto';

@Controller()
@ApiBearerAuth()
@ApiTags('Reports')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @UseGuards(ThrottlerGuard)
  @Post('listings/:id/reports')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.SEEKER)
  @ApiOperation({ summary: 'Report a published listing' })
  fileReport(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Reason,
  ) {
    return this.service.fileReport(req.user, id, body.reason);
  }

  @Get('admin/reports')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Review incoming reports' })
  reports(@Query() pagination: Page) {
    return this.service.reports(pagination);
  }

  @UseGuards(ThrottlerGuard)
  @Patch('admin/reports/:id')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Resolve or dismiss a pending report' })
  review(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Review,
  ) {
    return this.service.review(req.user, id, body.status, body.reviewNote);
  }
}
