import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, MaxLength } from 'class-validator';
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const email = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
export class LoginDto {
  @Transform(email) @IsEmail() @MaxLength(254) email!: string;
  @IsString() @Length(10, 128) password!: string;
}
export class RegisterDto extends LoginDto {
  @Transform(trim) @IsString() @Length(1, 100) name!: string;
}
