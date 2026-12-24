import { ThrottlerGuard } from '@nestjs/throttler';
import {
  Body,
  Controller,
  Delete,
  Header,
  HttpCode,
  Patch,
  Post,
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
  ApiOkResponse,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import {
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../../../common/guards/jwt-auth.guard';
import { MAX_IMAGE_BYTES } from '../../listings/domain/listing.rules';
import { ProfileService } from '../application/profile.service';

class UpdateProfileDto {
  @ApiProperty({ example: 'أحمد علي', minLength: 2, maxLength: 100 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replace(/\s+/gu, ' ') : value,
  )
  @IsString()
  @Length(2, 100)
  fullName!: string;
}
const profile = {
  schema: {
    example: {
      id: 'aeb44143-b98d-4f76-af6a-c253f27e7255',
      fullName: 'أحمد علي',
      role: 'SEEKER',
      status: 'ACTIVE',
      email: 'ahmed@example.com',
      avatarUrl: null,
      createdAt: '2026-12-01T12:00:00Z',
      emailVerifiedAt: '2026-12-01T12:01:00Z',
    },
  },
};
@ApiTags('Profile')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('auth/me')
export class ProfileController {
  constructor(private readonly profiles: ProfileService) {}
  @Patch()
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse(profile)
  rename(@Req() req: AuthenticatedRequest, @Body() body: UpdateProfileDto) {
    return this.profiles.rename(req.user.id, body.fullName);
  }

  @Post('avatar')
  @UseGuards(ThrottlerGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOkResponse({
    schema: {
      example: {
        ...profile.schema.example,
        avatarUrl: 'https://res.cloudinary.com/demo/image/upload/avatar.jpg',
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0 },
    }),
  )
  upload(
    @Req() req: AuthenticatedRequest,
    @UploadedFile() file?: { buffer: Buffer; mimetype: string },
  ) {
    return this.profiles.upload(req.user.id, file);
  }

  @Delete('avatar')
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse(profile)
  remove(@Req() req: AuthenticatedRequest) {
    return this.profiles.replace(req.user.id);
  }
}
