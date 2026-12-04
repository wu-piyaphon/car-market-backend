import { JwtAuthGuard } from '@/auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '@/auth/optional-jwt-auth.guard';
import {
  IMAGE_UPLOAD_LIMITS,
  MAX_CAR_IMAGES,
} from '@/common/constants/file.constants';
import { CarsService } from '@/cars/cars.service';
import { CarListQueryDto } from '@/cars/dtos/car-list-query.dto';
import { CreateCarDto } from '@/cars/dtos/create-car.dto';
import { UpdateCarDto } from '@/cars/dtos/update-car.dto';
import { User } from '@/common/decorators/user.decorator';
import { UserPayload } from '@/common/interfaces/user-payload.interface';
import { ImageFileValidationPipe } from '@/common/pipes/file-validation.presets';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
  ValidationPipe,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';

@Controller('cars')
export class CarsController {
  constructor(private readonly carsService: CarsService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FilesInterceptor('files', MAX_CAR_IMAGES, { limits: IMAGE_UPLOAD_LIMITS }),
  )
  create(
    @Body() createCarDto: CreateCarDto,
    @UploadedFiles(ImageFileValidationPipe)
    files: Express.Multer.File[],
    @User() user: UserPayload,
  ) {
    const userId = user.id;
    return this.carsService.create(createCarDto, files, userId);
  }

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  findAll(
    @Query(new ValidationPipe({ transform: true })) query: CarListQueryDto,
    @User() user?: UserPayload,
  ) {
    return this.carsService.findAllPaginated(query, {
      audience: user ? 'admin' : 'public',
    });
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  findOne(
    @Param('id')
    id: string,
  ) {
    return this.carsService.findOneById(id);
  }

  @Get('slug/:slug')
  findOneBySlug(@Param('slug') slug: string) {
    return this.carsService.findOneBySlug(slug);
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FilesInterceptor('files', MAX_CAR_IMAGES, { limits: IMAGE_UPLOAD_LIMITS }),
  )
  update(
    @Param('id') id: string,
    @Body() updateCarDto: UpdateCarDto,
    @UploadedFiles(ImageFileValidationPipe)
    files: Express.Multer.File[],
    @User() user: UserPayload,
  ) {
    const userId = user.id;
    return this.carsService.update(id, updateCarDto, files, userId);
  }

  @Put(':id/activate')
  @UseGuards(JwtAuthGuard)
  activate(@Param('id') id: string, @User() user: UserPayload) {
    const userId = user.id;
    return this.carsService.activate(id, userId);
  }

  @Put(':id/disable')
  @UseGuards(JwtAuthGuard)
  disable(@Param('id') id: string, @User() user: UserPayload) {
    const userId = user.id;
    return this.carsService.disable(id, userId);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  delete(@Param('id') id: string) {
    return this.carsService.delete(id);
  }
}
