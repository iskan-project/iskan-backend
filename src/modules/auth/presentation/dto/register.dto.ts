import {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
} from '../../domain/password';
import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, IsIn, MinLength, MaxLength } from 'class-validator';

export class RegisterDto {
  @ApiProperty({
    description: 'Full name used on the account.',
    example: 'Ahmed Ali',
    minLength: 2,
    maxLength: 100,
  })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName!: string;

  @ApiProperty({
    description: 'Address that will receive the verification code.',
    example: 'ahmed@example.com',
    maxLength: 191,
    format: 'email',
  })
  @IsEmail()
  @MaxLength(191)
  email!: string;

  @ApiProperty({
    description: 'Choose a unique password. This field is never returned.',
    example: '<choose-a-unique-password>',
    minLength: MIN_PASSWORD_LENGTH,
    maxLength: MAX_PASSWORD_LENGTH,
    format: 'password',
    writeOnly: true,
  })
  @IsString()
  @MinLength(MIN_PASSWORD_LENGTH)
  @MaxLength(MAX_PASSWORD_LENGTH)
  password!: string;

  @ApiProperty({
    description: 'Only property owners and seekers can register publicly.',
    enum: ['OWNER', 'SEEKER'],
    example: 'SEEKER',
  })
  @IsIn(['OWNER', 'SEEKER'])
  role!: 'OWNER' | 'SEEKER';
}
