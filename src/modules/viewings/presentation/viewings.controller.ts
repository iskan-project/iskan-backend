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
import { ViewingsService } from '../application/viewings.service';
import { Appointment } from './viewings.dto';

@Controller()
@ApiBearerAuth()
@ApiTags('Viewings')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ViewingsController {
  constructor(private readonly service: ViewingsService) {}

  @UseGuards(ThrottlerGuard)
  @Post('listings/:id/viewings')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.SEEKER)
  @ApiOperation({ summary: 'Propose a future viewing with a time zone' })
  requestViewing(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Appointment,
  ) {
    return this.service.requestViewing(
      req.user,
      id,
      new Date(body.scheduledAt),
    );
  }

  @Get('viewings')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.SEEKER, Role.OWNER)
  @ApiOperation({ summary: 'List your viewing requests' })
  viewings(@Req() req: AuthenticatedRequest, @Query() pagination: Page) {
    return this.service.viewings(req.user, pagination);
  }

  @Get('viewings/:id')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.SEEKER, Role.OWNER)
  @ApiOperation({ summary: 'Show private address only to the accepted seeker' })
  detail(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.detail(req.user, id);
  }

  @UseGuards(ThrottlerGuard)
  @Patch('viewings/:id/accept')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.OWNER)
  @ApiOperation({ summary: 'Accept a pending viewing' })
  accept(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.accept(req.user, id);
  }

  @UseGuards(ThrottlerGuard)
  @Patch('viewings/:id/reject')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.OWNER)
  @ApiOperation({ summary: 'Reject a pending viewing' })
  reject(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.reject(req.user, id);
  }

  @UseGuards(ThrottlerGuard)
  @Patch('viewings/:id/cancel')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.SEEKER, Role.OWNER)
  @ApiOperation({ summary: 'Cancel before the appointment starts' })
  cancel(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.cancel(req.user, id);
  }
}
