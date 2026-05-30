import { IsString, IsEnum, IsNumber, IsOptional, Min, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MovementType } from '@prisma/client';

export class CreateMovementDto {
  @ApiProperty({ example: 'item-uuid-here' })
  @IsString()
  itemId: string;

  @ApiProperty({ enum: MovementType, example: 'SALE' })
  @IsEnum(MovementType)
  type: MovementType;

  @ApiProperty({ example: 5.5, description: 'Absolute quantity (sign derived from type)' })
  @IsNumber()
  @Min(0.001)
  quantity: number;

  @ApiPropertyOptional({ example: 12.99 })
  @IsNumber()
  @IsOptional()
  unitCost?: number;

  @ApiPropertyOptional({ example: 'ORDER-12345' })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  reference?: string;

  @ApiPropertyOptional({ example: 'Spilled during prep' })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  notes?: string;
}
