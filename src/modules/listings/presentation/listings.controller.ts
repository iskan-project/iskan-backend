import { DiscoveryService } from '../application/discovery.service';
import { RecommendationsService } from '../application/recommendations.service';
import { MapQuery, RecommendationsQuery } from './discovery.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiConflictResponse,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { Role } from '../../../generated/prisma/client';
import {
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../../../common/guards/jwt-auth.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { ListingStatusService } from '../application/listing-status.service';
import { ListingSearchService } from '../application/listing-search.service';
import { ListingManagementService } from '../application/listings.service';
import {
  ListingImagesService,
  type UploadedImage,
} from '../application/listing-images.service';
import { MAX_IMAGE_BYTES } from '../domain/listing.rules';
import {
  CreateListingDto,
  UpdateListingDto,
  OwnerListingQuery,
  SearchListingsDto,
} from './listing.dto';
import {
  ImageResponse,
  OwnerListingPage,
  OwnerListingResponse,
  PublicListingPage,
  PublicListingResponse,
} from './listing-response.dto';

@ApiTags('Listings')
@Controller('listings')
export class PublicListingsController {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly recommendations: RecommendationsService,
    private readonly listings: ListingSearchService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Browse published listings with filters and pagination',
  })
  @ApiOkResponse({ type: PublicListingPage })
  @ApiBadRequestResponse({ description: 'Invalid filters' })
  search(@Query() query: SearchListingsDto) {
    return this.listings.search(query);
  }

  @Get('map')
  @ApiOkResponse({
    schema: {
      example: [
        {
          areaId: '849bc746-cc7b-427e-a90d-638878592324',
          nameAr: 'غزة',
          nameEn: 'Gaza',
          latitude: 31.502,
          longitude: 34.467,
          count: 3,
        },
      ],
    },
  })
  map(@Query() query: MapQuery) {
    return this.discovery.map(query);
  }

  @Get('recommended')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ type: PublicListingResponse, isArray: true })
  recommended(
    @Req() req: AuthenticatedRequest,
    @Query() query: RecommendationsQuery,
  ) {
    return this.recommendations.recommend(req.user.id, query.limit);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'View public details without private address or owner information',
  })
  @ApiOkResponse({ type: PublicListingResponse })
  @ApiNotFoundResponse({ description: 'No published listing found' })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.listings.publicById(id);
  }
}

@ApiTags('Owner listings')
@ApiBearerAuth()
@ApiUnauthorizedResponse({
  description: 'A verified active session is required',
})
@ApiForbiddenResponse({ description: 'Owner role required' })
@ApiBadRequestResponse({ description: 'Invalid request' })
@ApiNotFoundResponse({ description: 'Listing or image not found' })
@ApiConflictResponse({ description: 'Invalid listing state or catalog limit' })
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.OWNER)
@Controller('owner/listings')
export class OwnerListingsController {
  constructor(
    private readonly listings: ListingManagementService,
    private readonly lifecycle: ListingStatusService,
    private readonly images: ListingImagesService,
  ) {}

  @Header('Cache-Control', 'no-store')
  @Post()
  @ApiOperation({ summary: 'Create a draft listing' })
  @ApiCreatedResponse({ type: OwnerListingResponse })
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateListingDto) {
    return this.listings.create(req.user.id, dto);
  }

  @Header('Cache-Control', 'no-store')
  @Get()
  @ApiOkResponse({ type: OwnerListingPage })
  mine(@Req() req: AuthenticatedRequest, @Query() query: OwnerListingQuery) {
    return this.listings.mine(req.user.id, query);
  }

  @Header('Cache-Control', 'no-store')
  @Get(':id')
  @ApiOkResponse({ type: OwnerListingResponse })
  detail(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.listings.mineById(req.user.id, id);
  }

  @Header('Cache-Control', 'no-store')
  @Patch(':id')
  @ApiOperation({
    summary: 'Update an owned listing; published listings return to review',
  })
  @ApiOkResponse({ type: OwnerListingResponse })
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateListingDto,
  ) {
    return this.listings.update(req.user.id, id, dto);
  }

  @Header('Cache-Control', 'no-store')
  @Post(':id/submit')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Submit a draft or rejected listing for administrator review',
  })
  @ApiOkResponse({ type: OwnerListingResponse })
  submit(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.lifecycle.submit(req.user.id, id);
  }

  @Header('Cache-Control', 'no-store')
  @Post(':id/close')
  @HttpCode(200)
  @ApiOkResponse({ type: OwnerListingResponse })
  close(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.lifecycle.close(req.user.id, id);
  }

  @Header('Cache-Control', 'no-store')
  @Post(':id/sold')
  @HttpCode(200)
  @ApiOkResponse({ type: OwnerListingResponse })
  sold(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.lifecycle.finish(req.user.id, id, 'SOLD');
  }

  @Header('Cache-Control', 'no-store')
  @Post(':id/rented')
  @HttpCode(200)
  @ApiOkResponse({ type: OwnerListingResponse })
  rented(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.lifecycle.finish(req.user.id, id, 'RENTED');
  }

  @Header('Cache-Control', 'no-store')
  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Listing soft-deleted' })
  remove(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.listings.remove(req.user.id, id);
  }

  @Header('Cache-Control', 'no-store')
  @Post(':id/images')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0, parts: 2 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiCreatedResponse({ type: ImageResponse })
  @ApiServiceUnavailableResponse({
    description: 'Cloudinary unavailable or not configured',
  })
  upload(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file?: UploadedImage,
  ) {
    return this.images.upload(req.user.id, id, file);
  }

  @Header('Cache-Control', 'no-store')
  @Delete(':id/images/:imageId')
  @HttpCode(204)
  @ApiNoContentResponse()
  removeImage(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ) {
    return this.images.remove(req.user.id, id, imageId);
  }

  @Header('Cache-Control', 'no-store')
  @Patch(':id/images/:imageId/main')
  @ApiOkResponse({ type: OwnerListingResponse })
  mainImage(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ) {
    return this.images.setMain(req.user.id, id, imageId);
  }
}
