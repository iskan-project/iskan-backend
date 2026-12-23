import { Reflector } from '@nestjs/core';
import type { Role } from '../../generated/prisma/client';

export const rolesMetadata = Reflector.createDecorator<readonly Role[]>();
export const Roles = (...roles: Role[]) => rolesMetadata(roles);
