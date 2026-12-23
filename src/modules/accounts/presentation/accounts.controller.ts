import {
  Body,
  Controller,
  Get,
  Patch,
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
import { AccountsService } from '../application/accounts.service';
import { AccountState } from './accounts.dto';

@Controller()
@ApiBearerAuth()
@ApiTags('Accounts')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AccountsController {
  constructor(private readonly service: AccountsService) {}

  @Get('admin/users')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Browse user accounts' })
  users(@Query() pagination: Page) {
    return this.service.users(pagination);
  }

  @UseGuards(ThrottlerGuard)
  @Patch('admin/users/:id/status')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Suspend or restore a non-admin account' })
  setStatus(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AccountState,
  ) {
    return this.service.setStatus(req.user, id, body.status);
  }
}
