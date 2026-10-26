import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto } from './dto';
import { ActorRequest, JwtGuard } from './guards';
const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === 'true',
  sameSite: 'lax' as const,
  path: '/',
});
@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  @Post('register') async register(
    @Body() input: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const session = await this.auth.register(input);
    response.cookie('access_token', session.accessToken, { ...cookieOptions(), maxAge: 900_000 });
    return session.user;
  }
  @Post('login') @HttpCode(200) async login(
    @Body() input: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const session = await this.auth.login(input);
    response.cookie('access_token', session.accessToken, { ...cookieOptions(), maxAge: 900_000 });
    return session.user;
  }
  @Get('me') @UseGuards(JwtGuard) me(@Req() request: ActorRequest) {
    return this.auth.me(request.user!.id);
  }
  @Post('logout') @HttpCode(200) logout(@Res({ passthrough: true }) response: Response) {
    response.clearCookie('access_token', cookieOptions());
    return { ok: true };
  }
}
