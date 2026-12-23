import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({
    description: 'Current opaque token from login or the last refresh.',
    example: '<refresh-token>',
    writeOnly: true,
    pattern: '^[A-Za-z0-9_-]{43}$',
  })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'Invalid refresh token format' })
  refreshToken!: string;
}
