import { Car } from '@/cars/entities/car.entity';
import { Role } from '@/common/enums/role.enum';
import { EstimateRequest } from '@/estimate-requests/entities/estimate-request.entity';
import { SellingRequest } from '@/selling-requests/entities/selling-request.entity';
import {
  Column,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

@Entity('users')
@Unique('UQ_users_email', ['email'])
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  firstName: string;

  @Column()
  lastName: string;

  @Column()
  email: string;

  @Column()
  password: string;

  @Column({ type: 'enum', enum: Role })
  role: Role;

  // Raised on sign-out; refresh tokens issued under an older value stop working
  @Column({ default: 0 })
  tokenVersion: number;

  @OneToMany(() => Car, (car) => car.createdBy)
  createdCars: Car[];

  @OneToMany(() => Car, (car) => car.updatedBy)
  updatedCars: Car[];

  @OneToMany(() => SellingRequest, (sellingRequest) => sellingRequest.updatedBy)
  updatedSellingRequests: SellingRequest[];

  @OneToMany(
    () => EstimateRequest,
    (estimateRequest) => estimateRequest.updatedBy,
  )
  updatedEstimateRequests: EstimateRequest[];
}
