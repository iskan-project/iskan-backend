import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiOkResponse } from '@nestjs/swagger';
import { DiscoveryService } from '../application/discovery.service';
import { SuggestionsQuery } from './discovery.dto';
@Controller('search')
@ApiTags('Listings')
export class SuggestionsController {
  constructor(private readonly discovery: DiscoveryService) {}
  @Get('suggestions')
  @ApiOkResponse({
    schema: {
      example: [
        {
          type: 'AREA',
          id: '849bc746-cc7b-427e-a90d-638878592324',
          name: 'غزة',
        },
      ],
    },
  })
  suggestions(@Query() query: SuggestionsQuery) {
    return this.discovery.suggest(query);
  }
}
