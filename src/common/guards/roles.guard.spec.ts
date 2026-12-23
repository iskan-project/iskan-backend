import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '../../generated/prisma/client';
import { Roles } from '../decorators/roles.decorator';
import { RolesGuard } from './roles.guard';

@Roles(Role.OWNER)
class ControllerFixture {
  atClass() {}
  @Roles(Role.ADMIN)
  atMethod() {}
}
describe(RolesGuard.name, () => {
  const guard = new RolesGuard(new Reflector());
  const request = (handler: keyof ControllerFixture, role?: Role) =>
    ({
      getHandler: () => ControllerFixture.prototype[handler],
      getClass: () => ControllerFixture,
      switchToHttp: () => ({
        getRequest: () => ({
          user: role ? { role } : undefined,
          body: { role: Role.ADMIN },
        }),
      }),
    }) as unknown as ExecutionContext;

  it('allows the required database role', () =>
    expect(guard.canActivate(request('atClass', Role.OWNER))).toBe(true));
  it('uses method requirements and ignores the body role', () =>
    expect(guard.canActivate(request('atMethod', Role.OWNER))).toBe(false));
  it('requires an authenticated user', () =>
    expect(() => guard.canActivate(request('atMethod'))).toThrow(
      'Unauthorized',
    ));
});
