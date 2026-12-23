import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtAuthGuard, type AuthenticatedRequest } from './jwt-auth.guard';
import type { SessionService } from '../../modules/auth/application/session.service';

describe('JwtAuthGuard', () => {
  const authenticate = jest.fn();
  const sessions = { authenticate } as unknown as SessionService;
  const guard = new JwtAuthGuard(sessions);
  const request = { headers: {} } as AuthenticatedRequest;
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as ExecutionContext;

  beforeEach(() => {
    authenticate.mockReset();
  });
  it.each([
    undefined,
    '',
    'Basic fixture',
    'Bearer',
    'Bearer a b',
    'Bearer a,b',
  ])(
    'rejects a missing or malformed bearer header (case %#)',
    async (authorization) => {
      request.headers.authorization = authorization;
      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(authenticate).not.toHaveBeenCalled();
    },
  );

  it('sets the authenticated user on the request', async () => {
    const user = { id: 'test-user', fullName: 'Test User', role: 'SEEKER' };
    authenticate.mockResolvedValue(user);
    request.headers.authorization = 'Bearer fixture';
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(authenticate).toHaveBeenCalledWith('fixture');
    expect(request.user).toBe(user);
  });
});
