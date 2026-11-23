import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Equals,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class ApproveDocumentDto {
  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  revision!: number;

  @ApiProperty({ enum: [true] })
  @Equals(true)
  reviewed!: true;

  @ApiPropertyOptional({
    description: 'Fonte consultada e evidência da correspondência do DOI.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  doiEvidence?: string;
}
