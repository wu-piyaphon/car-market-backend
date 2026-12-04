import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUniqueUserEmail1764806400000 implements MigrationInterface {
  name = 'AddUniqueUserEmail1764806400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "UQ_users_email" UNIQUE ("email")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" DROP CONSTRAINT "UQ_users_email"`,
    );
  }
}
