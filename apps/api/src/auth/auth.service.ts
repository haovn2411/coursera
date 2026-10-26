import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, User } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { PasswordService } from './password.service';
import { LoginDto, RegisterDto } from './dto';
export type PublicUser = Pick<User, 'id' | 'name' | 'email'>;
const publicUser = (user: User): PublicUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
});
@Injectable()
export class AuthService {
  constructor(
    private readonly db: PrismaService,
    private readonly passwords: PasswordService,
    private readonly jwt: JwtService,
  ) {}
  async register(input: RegisterDto) {
    try {
      const user = await this.db.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash: await this.passwords.hash(input.password),
        },
      });
      return this.session(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Email đã được sử dụng');
      throw error;
    }
  }
  async login(input: LoginDto) {
    const user = await this.db.user.findUnique({ where: { email: input.email } });
    const hash = user?.passwordHash ?? 'scrypt:00000000000000000000000000000000:' + '0'.repeat(128);
    const valid = await this.passwords.verify(input.password, hash);
    if (!user || !valid) throw new UnauthorizedException('Email hoặc mật khẩu không đúng');
    return this.session(user);
  }
  async me(id: string) {
    const user = await this.db.user.findUnique({ where: { id } });
    if (!user) throw new UnauthorizedException();
    return publicUser(user);
  }
  private session(user: User) {
    return { user: publicUser(user), accessToken: this.jwt.sign({ sub: user.id }) };
  }
}
