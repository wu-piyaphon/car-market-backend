import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * For routes that serve both the public site and the admin. A request with no
 * Authorization header goes through as anonymous. A request that sends a token
 * must send a valid one, so an expired admin session gets a 401 and refreshes
 * instead of silently receiving the public view.
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    if (!request.headers.authorization) {
      return true;
    }
    return super.canActivate(context);
  }
}
