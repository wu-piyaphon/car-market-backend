import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUppercase,
  IsUrl,
  ValidateNested,
} from 'class-validator';

export class ImportBrandDto {
  @IsString()
  @IsNotEmpty()
  @IsUppercase()
  id: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsUrl(
    { protocols: ['https'], require_protocol: true },
    { message: 'imageUrl must be a valid https URL' },
  )
  @IsOptional()
  imageUrl?: string;
}

export class ImportBrandsDto {
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => ImportBrandDto)
  brands: ImportBrandDto[];
}
