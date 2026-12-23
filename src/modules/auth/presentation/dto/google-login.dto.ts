import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { Role } from '../../../../generated/prisma/client';

export const publicRoles = [Role.OWNER, Role.SEEKER] as const;
export type PublicRole = (typeof publicRoles)[number];

export class GoogleLoginDto {
  @ApiProperty({
    example: '<google-id-token>',
    description: 'Google-signed ID token issued to the ISKAN server client ID.',
    writeOnly: true,
  })
  @IsString()
  @MaxLength(4096)
  @Matches(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/, {
    message: 'Invalid Google ID token format',
  })
  idToken!: string;

  @ApiPropertyOptional({
    enum: publicRoles,
    example: 'SEEKER',
    description:
      'Required only when creating the account. Existing roles are preserved.',
  })
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined)
  @IsIn(publicRoles)
  role?: PublicRole;
}
