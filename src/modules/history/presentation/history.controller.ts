import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiTags,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiProperty,
  OmitType,
} from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import {
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../../../common/guards/jwt-auth.guard';
import { SearchListingsDto } from '../../listings/presentation/listing.dto';
import { HistoryService } from '../application/history.service';

class SearchHistoryDto extends OmitType(SearchListingsDto, [
  'page',
  'limit',
  'sort',
]) {}
const id = 'bbd4c74b-e747-4e78-bb5f-33986225d652';
class VisitDto {
  @ApiProperty({ format: 'uuid', example: id }) @IsUUID('4') listingId!: string;
}
const search = {
  id,
  filters: { q: 'غزة', minRooms: 2 },
  createdAt: '2026-12-24T12:00:00Z',
};
const view = { listingId: id, viewedAt: search.createdAt };
@ApiTags('History')
@Controller()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class HistoryController {
  constructor(private readonly history: HistoryService) {}
  @Post('search/history')
  @ApiBody({
    type: SearchHistoryDto,
    examples: { area: { value: search.filters } },
  })
  @ApiCreatedResponse({ schema: { example: search } })
  save(@Req() req: AuthenticatedRequest, @Body() body: SearchHistoryDto) {
    return this.history.saveSearch(req.user.id, body);
  }
  @Get('search/history')
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ schema: { example: [search] } })
  searches(@Req() req: AuthenticatedRequest) {
    return this.history.searches(req.user.id);
  }
  @Delete('search/history/:id')
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.history.remove(req.user.id, id);
  }
  @Delete('search/history')
  @HttpCode(204)
  @ApiNoContentResponse()
  clearSearches(@Req() req: AuthenticatedRequest) {
    return this.history.clear(req.user.id, 'searches');
  }
  @Post('history/views')
  @ApiCreatedResponse({ schema: { example: view } })
  record(@Req() req: AuthenticatedRequest, @Body() body: VisitDto) {
    return this.history.visit(req.user.id, body.listingId);
  }
  @Get('history/views')
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({
    schema: {
      example: [
        { ...view, listing: { id, title: 'شقة في غزة', status: 'PUBLISHED' } },
      ],
    },
  })
  views(@Req() req: AuthenticatedRequest) {
    return this.history.views(req.user.id);
  }
  @Delete('history/views')
  @HttpCode(204)
  @ApiNoContentResponse()
  clearViews(@Req() req: AuthenticatedRequest) {
    return this.history.clear(req.user.id, 'views');
  }
}
