import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';
import { EmailDto } from './email.dto';

export class EmailCodeDto extends EmailDto {
  @ApiProperty({
    description:
      'Six digits from the latest email, including any leading zeros.',
    writeOnly: true,
    minLength: 6,
    maxLength: 6,
    pattern: '^[0-9]{6}$',
    example: '012345',
  })
  @IsString()
  @Matches(/^[0-9]{6}$/, { message: 'Enter a six-digit code' })
  token!: string;
}
