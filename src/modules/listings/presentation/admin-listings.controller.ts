import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiTags,
  ApiBadRequestResponse,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiConflictResponse,
} from '@nestjs/swagger';
import { Role } from '../../../generated/prisma/client';
import {
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../../../common/guards/jwt-auth.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { ListingModerationService } from '../application/listing-moderation.service';
import { BulkApproveDto, PageDto, RejectListingDto } from './listing.dto';
import { AdminListingPage, AdminListingResponse } from './listing-response.dto';

@ApiTags('Admin listing review')
@ApiBearerAuth()
@ApiUnauthorizedResponse({
  description: 'A verified active session is required',
})
@ApiForbiddenResponse({ description: 'Admin role required' })
@ApiBadRequestResponse({ description: 'Invalid request or ineligible listing' })
@ApiNotFoundResponse({ description: 'Listing not found' })
@ApiConflictResponse({ description: 'Invalid listing state' })
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin/listings')
export class AdminListingsController {
  constructor(private readonly listings: ListingModerationService) {}

  @Header('Cache-Control', 'no-store')
  @Get('pending')
  @ApiOkResponse({ type: AdminListingPage })
  pending(@Query() query: PageDto) {
    return this.listings.pending(query);
  }

  @Header('Cache-Control', 'no-store')
  @Post('bulk-approve')
  @HttpCode(200)
  @ApiOkResponse({
    description: 'Independent approval result for each requested listing',
    schema: {
      type: 'object',
      properties: {
        results: {
          type: 'array',
          items: {
            type: 'object',
            required: ['id', 'approved'],
            properties: {
              id: { type: 'string', format: 'uuid' },
              approved: { type: 'boolean' },
              reason: { type: 'string' },
            },
          },
        },
      },
    },
  })
  bulkApprove(@Req() req: AuthenticatedRequest, @Body() dto: BulkApproveDto) {
    return this.listings.bulkApprove(req.user.id, dto.ids);
  }

  @Header('Cache-Control', 'no-store')
  @Post(':id/approve')
  @HttpCode(200)
  @ApiOkResponse({ type: AdminListingResponse })
  approve(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.listings.approve(req.user.id, id);
  }

  @Header('Cache-Control', 'no-store')
  @Post(':id/reject')
  @HttpCode(200)
  @ApiOkResponse({ type: AdminListingResponse })
  reject(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectListingDto,
  ) {
    return this.listings.reject(req.user.id, id, dto.reason);
  }

  @Header('Cache-Control', 'no-store')
  @Post(':id/hide')
  @HttpCode(200)
  @ApiOkResponse({ type: AdminListingResponse })
  hide(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.listings.hide(req.user.id, id);
  }
}
