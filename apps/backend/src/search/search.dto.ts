import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, Max, Min } from 'class-validator';

export class HistoricalQueryDto {
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  historical = false;
}

export class AuthorNetworkQueryDto extends HistoricalQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3)
  depth = 1;
}
