import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { isUUID } from 'class-validator';
import { Request } from 'express';
export interface ActorRequest extends Request {
  user?: { id: string };
}
@Injectable()
export class OriginGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
      request.headers.origin !== process.env.APP_ORIGIN
    ) {
      throw new ForbiddenException('Origin không được phép');
    }
    return true;
  }
}
@Injectable()
export class OptionalJwtGuard implements CanActivate {
  constructor(protected readonly jwt: JwtService) {}
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<ActorRequest>();
    const token = request.cookies?.access_token;
    if (typeof token === 'string') {
      try {
        const payload = this.jwt.verify<{ sub: string }>(token, { algorithms: ['HS256'] });
        if (isUUID(payload.sub)) request.user = { id: payload.sub };
      } catch {
        /* Public pages remain available after a session expires. */
      }
    }
    return true;
  }
}
@Injectable()
export class JwtGuard extends OptionalJwtGuard {
  override canActivate(context: ExecutionContext) {
    super.canActivate(context);
    if (!context.switchToHttp().getRequest<ActorRequest>().user)
      throw new UnauthorizedException('Vui lòng đăng nhập');
    return true;
  }
}
