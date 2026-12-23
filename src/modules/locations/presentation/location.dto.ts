import { ApiProperty } from '@nestjs/swagger';

export class GovernorateDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'غزة' })
  nameAr!: string;

  @ApiProperty({ example: 'Gaza' })
  nameEn!: string;
}

export class AreaDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  governorateId!: string;

  @ApiProperty({ example: 'الرمال الشمالي' })
  nameAr!: string;

  @ApiProperty({ example: 'North Al-Rimal' })
  nameEn!: string;
}
