import { Controller, Get, UseGuards, Req, Header } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { Role } from '../../../generated/prisma/client';
import {
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { DashboardService } from '../application/dashboard.service';

@Controller()
@ApiBearerAuth()
@ApiTags('Dashboard')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get('owner/dashboard')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.OWNER)
  @ApiOperation({
    summary: 'Summarize inventory, remaining slots and requests',
  })
  ownerSummary(@Req() req: AuthenticatedRequest) {
    return this.service.ownerSummary(req.user);
  }
  @Get('admin/dashboard')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Summarize users, listings and reports' })
  systemSummary() {
    return this.service.systemSummary();
  }
}
