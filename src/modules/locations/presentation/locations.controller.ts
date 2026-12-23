import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { LocationsService } from '../application/locations.service';
import { AreaDto, GovernorateDto } from './location.dto';

@ApiTags('Locations')
@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Get('governorates')
  @ApiOperation({ summary: 'List Gaza Strip governorates' })
  @ApiOkResponse({ type: GovernorateDto, isArray: true })
  listGovernorates() {
    return this.locations.listGovernorates();
  }

  @Get('governorates/:governorateId/areas')
  @ApiOperation({ summary: 'List areas within a governorate' })
  @ApiParam({
    name: 'governorateId',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({ type: AreaDto, isArray: true })
  @ApiBadRequestResponse({ description: 'Invalid governorate UUID.' })
  @ApiNotFoundResponse({ description: 'Governorate not found.' })
  listAreas(@Param('governorateId', ParseUUIDPipe) governorateId: string) {
    return this.locations.listAreas(governorateId);
  }
}
