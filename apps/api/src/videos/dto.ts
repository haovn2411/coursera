import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsString, Length, Min } from 'class-validator';
export class UploadIntentDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 200)
  title!: string;
  @IsIn(['video/mp4', 'video/webm']) contentType!: string;
  @IsInt() @Min(1) sizeBytes!: number;
}
