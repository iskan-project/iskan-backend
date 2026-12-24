import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiOkResponse,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import {
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../../../common/guards/jwt-auth.guard';
import { Page } from '../../../common/dto/page.dto';
import { NotificationsService } from '../application/notifications.service';

@Controller('notifications')
@ApiTags('Notifications')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({
    schema: {
      example: {
        items: [
          {
            id: '5a20fe7c-6a18-44ab-9a38-fa20c9ae4968',
            action: 'INQUIRY_ANSWERED',
            targetId: 'ad8f46b1-3eb1-4567-84f9-c9b594978eb8',
            createdAt: '2026-12-24T12:00:00Z',
            readAt: null,
          },
        ],
        total: 1,
        page: 1,
        limit: 20,
        totalPages: 1,
      },
    },
  })
  list(@Req() req: AuthenticatedRequest, @Query() page: Page) {
    return this.notifications.list(req.user.id, page);
  }
  @Get('unread-count')
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ schema: { example: { count: 2 } } })
  count(@Req() req: AuthenticatedRequest) {
    return this.notifications.unread(req.user.id);
  }
  @Patch('read-all')
  @ApiOkResponse({ schema: { example: { updated: 2 } } })
  all(@Req() req: AuthenticatedRequest) {
    return this.notifications.read(req.user.id);
  }
  @Patch(':id/read')
  @ApiOkResponse({ schema: { example: { updated: 1 } } })
  read(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notifications.read(req.user.id, id);
  }
  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.notifications.remove(req.user.id, id);
  }
}
