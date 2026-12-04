import { CarCategory } from '@/car-categories/entities/car-category.entity';
import { CarBrandsService } from '@/car-brands/car-brands.service';
import { CarListQueryDto } from '@/cars/dtos/car-list-query.dto';
import { CarListResponseDto } from '@/cars/dtos/car-list-response.dto';
import { CreateCarDto } from '@/cars/dtos/create-car.dto';
import { UpdateCarDto } from '@/cars/dtos/update-car.dto';
import { Car } from '@/cars/entities/car.entity';
import { AwsS3Service } from '@/common/aws-s3.service';
import { TRANSMISSION_TRANSLATIONS } from '@/common/constants/translation.constants';
import { PaginationResponseDto } from '@/common/dtos/pagination-response.dto';
import { generateCarSlug } from '@/common/utils/slug.utils';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

// ----------------------------------------------------------------------

const CAR_IMAGE_DESTINATION = (brand: string) => `cars/${brand}`;

// The public site sees active cars only, and never a license plate
type CarAudience = 'admin' | 'public';

const withoutLicensePlates = <
  T extends { originalLicensePlate?: unknown; currentLicensePlate?: unknown },
>(
  car: T,
) => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { originalLicensePlate, currentLicensePlate, ...rest } = car;
  return rest;
};

// ----------------------------------------------------------------------

@Injectable()
export class CarsService {
  private readonly logger = new Logger(CarsService.name);

  constructor(
    @InjectRepository(Car)
    private carsRepository: Repository<Car>,
    private carBrandsService: CarBrandsService,
    private awsS3Service: AwsS3Service,
  ) {}

  async create(
    car: CreateCarDto,
    files: Express.Multer.File[],
    userId: string,
  ) {
    const brand = await this.carBrandsService.findOne(car.brandId);
    const slug = generateCarSlug(brand.name, car);

    const images = await Promise.all(
      files.map((file) =>
        this.awsS3Service.uploadFile(file, CAR_IMAGE_DESTINATION(brand.id)),
      ),
    );

    const createdCar = this.carsRepository.create({
      ...car,
      images,
      slug,
      brand: {
        id: car.brandId,
      },
      type: {
        id: car.typeId,
      },
      category: car.categoryId ? { id: car.categoryId } : null,
      createdBy: {
        id: userId,
      },
    });

    return this.carsRepository.save(createdCar);
  }

  async findAllPaginated(
    query: CarListQueryDto,
    { audience }: { audience: CarAudience } = { audience: 'public' },
  ) {
    const isPublic = audience === 'public';
    const {
      page = 1,
      pageSize = 10,
      type,
      brand,
      category,
      transmission,
      model,
      subModel,
      color,
      modelYear,
      engineType,
      engineCapacity,
      minMileage,
      maxMileage,
      minPrice,
      maxPrice,
      salesType,
      keyword,
    } = query;
    const isActive = isPublic ? true : query.isActive;

    const qb = this.carsRepository
      .createQueryBuilder('car')
      .withDeleted()
      .leftJoinAndSelect('car.brand', 'brand')
      .leftJoinAndSelect('car.type', 'type')
      .leftJoinAndSelect('car.category', 'category')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    // Equality filters
    const eqFilters = [
      { field: 'type', value: type, path: 'type.id' },
      { field: 'brand', value: brand, path: 'brand.id' },
      { field: 'category', value: category, path: 'category.id' },
      { field: 'model', value: model, path: 'car.model' },
      { field: 'subModel', value: subModel, path: 'car.sub_model' },
      { field: 'transmission', value: transmission, path: 'car.transmission' },
      { field: 'color', value: color, path: 'car.color' },
      { field: 'modelYear', value: modelYear, path: 'car.model_year' },
      { field: 'engineType', value: engineType, path: 'car.engine_type' },
      {
        field: 'engineCapacity',
        value: engineCapacity,
        path: 'car.engine_capacity',
      },
      { field: 'salesType', value: salesType, path: 'car.sales_type' },
      { field: 'isActive', value: isActive, path: 'car.is_active' },
    ];

    eqFilters.forEach(({ field, value, path }) => {
      if (value !== undefined && value !== null && value !== '') {
        qb.andWhere(`${path} = :${field}`, { [field]: value });
      }
    });

    // Range filters
    if (minMileage !== undefined || maxMileage !== undefined) {
      qb.andWhere('car.mileage >= :minMileage', {
        minMileage: minMileage ?? 0,
      });
      qb.andWhere('car.mileage <= :maxMileage', {
        maxMileage: maxMileage ?? 10000000,
      });
    }

    if (minPrice !== undefined || maxPrice !== undefined) {
      qb.andWhere('car.price >= :minPrice', { minPrice: minPrice ?? 0 });
      qb.andWhere('car.price <= :maxPrice', {
        maxPrice: maxPrice ?? 10000000,
      });
    }

    // Keyword filter
    if (keyword) {
      // Matching on a plate would let the public site confirm one by search
      const plateMatch = isPublic
        ? ''
        : `OR car.original_license_plate ILIKE :keyword
        OR car.current_license_plate ILIKE :keyword`;
      qb.andWhere(
        `(car.model ILIKE :keyword
        OR car.sub_model ILIKE :keyword
        ${plateMatch}
        OR brand.name ILIKE :keyword
        OR CONCAT(brand.name, ' ', car.model) ILIKE :keyword
        OR CONCAT(brand.name, ' ', car.model, ' ', car.sub_model) ILIKE :keyword)`,
        { keyword: `%${keyword}%` },
      );
    }

    const [cars, total] = await qb.getManyAndCount();

    return new PaginationResponseDto({
      items: cars.map((car) => {
        const item = new CarListResponseDto(car);
        return isPublic ? withoutLicensePlates(item) : item;
      }),
      total,
      page,
      pageSize,
    });
  }

  async findOneById(carId: string) {
    const car = await this.carsRepository.findOne({
      where: { id: carId },
      relations: ['brand', 'type', 'category', 'createdBy', 'updatedBy'],
      withDeleted: true,
    });

    if (!car) {
      throw new NotFoundException('Car not found');
    }

    return car;
  }

  async findOneBySlug(slug: string) {
    const car = await this.carsRepository.findOne({
      where: { slug, isActive: true },
      relations: ['brand', 'type', 'category'],
      withDeleted: true,
    });

    if (!car) {
      throw new NotFoundException('Car not found');
    }

    const translatedCarData = {
      ...withoutLicensePlates(car),
      transmission:
        TRANSMISSION_TRANSLATIONS[car.transmission] || car.transmission,
    };

    return translatedCarData;
  }

  async update(
    carId: string,
    updateCarDto: UpdateCarDto,
    files: Express.Multer.File[],
    userId: string,
  ) {
    const existingCar = await this.findOneById(carId);

    const oldImages = existingCar.images;
    const brandId = updateCarDto.brandId ?? existingCar.brand.id;

    const images = await Promise.all(
      files.map((image) =>
        this.awsS3Service.uploadFile(image, CAR_IMAGE_DESTINATION(brandId)),
      ),
    );

    const updatedCar = this.carsRepository.merge(existingCar, {
      ...updateCarDto,
      brand: {
        id: updateCarDto.brandId,
      },
      type: {
        id: updateCarDto.typeId,
      },
      images,
    });
    if (updateCarDto.categoryId !== undefined) {
      updatedCar.category = updateCarDto.categoryId
        ? ({ id: updateCarDto.categoryId } as CarCategory)
        : null;
    }

    const savedCar = await this.carsRepository.save({
      ...updatedCar,
      updatedBy: {
        id: userId,
      },
    });

    if (oldImages.length > 0) {
      try {
        await this.awsS3Service.deleteFile(oldImages);
      } catch (error) {
        this.logger.warn(
          `Car ${carId} saved but old images were not deleted: ${error.message}`,
        );
      }
    }

    return savedCar;
  }

  async activate(carId: string, userId: string) {
    const car = await this.findOneById(carId);

    car.isActive = true;

    return this.carsRepository.save({
      ...car,
      updatedBy: {
        id: userId,
      },
    });
  }

  async disable(carId: string, userId: string) {
    const car = await this.findOneById(carId);

    car.isActive = false;

    return this.carsRepository.save({
      ...car,
      updatedBy: {
        id: userId,
      },
    });
  }

  async delete(carId: string) {
    const car = await this.carsRepository.findOne({
      where: { id: carId },
    });

    if (!car) {
      throw new NotFoundException('Car not found');
    }

    await this.awsS3Service.deleteFile(car.images);
    await this.carsRepository.delete(carId);
  }
}
