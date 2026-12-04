import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { MAX_PAGE_SIZE } from '@/common/constants/pagination.constants';

import { RequestContactStatus } from '@/common/enums/request.enum';
import { toNumber } from '@/common/utils/transform.utils';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

export class EstimateRequestListQueryDto {
  @IsOptional()
  @IsString()
  @ApiPropertyOptional({
    description:
      'Keyword to search by first name, last name, nickname, or phone number',
  })
  keyword?: string;

  @IsOptional()
  @IsEnum(RequestContactStatus)
  @ApiPropertyOptional({
    enum: RequestContactStatus,
    description: 'Estimate request status',
  })
  status?: RequestContactStatus;

  @IsInt()
  @Min(1)
  @Transform(({ value }) => toNumber(value))
  @ApiPropertyOptional({ default: 1, description: 'Page number' })
  page: number;

  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  @Transform(({ value }) => toNumber(value))
  @ApiPropertyOptional({ default: 10, description: 'Page size' })
  pageSize: number;
}
