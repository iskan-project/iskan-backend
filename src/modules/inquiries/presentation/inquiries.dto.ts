import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { Trim } from '../../../common/decorators/trim.decorator';

export class Question {
  @ApiProperty({ maxLength: 1000 })
  @Trim()
  @IsString()
  @Length(1, 1000)
  question!: string;
}

export class Answer {
  @ApiProperty({ maxLength: 1000 })
  @Trim()
  @IsString()
  @Length(1, 1000)
  answer!: string;
}
