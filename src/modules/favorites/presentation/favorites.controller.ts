import {
  Controller,
  Get,
  Put,
  Delete,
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
import { FavoritesQuery } from './favorites-query.dto';
import { FavoritesService } from '../application/favorites.service';

@Controller()
@ApiBearerAuth()
@ApiTags('Favorites')
@UseGuards(JwtAuthGuard, RolesGuard)
export class FavoritesController {
  constructor(private readonly service: FavoritesService) {}

  @UseGuards(ThrottlerGuard)
  @Put('favorites/:id')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.SEEKER)
  @ApiOperation({ summary: 'Save a published listing once' })
  save(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.save(req.user, id);
  }

  @UseGuards(ThrottlerGuard)
  @Delete('favorites/:id')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.SEEKER)
  @ApiOperation({ summary: 'Remove a saved listing' })
  remove(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.remove(req.user, id);
  }

  @Get('favorites')
  @Header('Cache-Control', 'private, no-store')
  @Roles(Role.SEEKER)
  @ApiOperation({ summary: 'List saved listings with availability' })
  favorites(
    @Req() req: AuthenticatedRequest,
    @Query() pagination: FavoritesQuery,
  ) {
    return this.service.favorites(req.user, pagination);
  }
}
