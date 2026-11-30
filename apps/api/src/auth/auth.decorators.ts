import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { StaffRole } from '../generated/prisma/client.js';

/** Кто делает запрос. Заполняется AuthGuard на каждом защищённом запросе. */
export interface AuthContext {
  userId: string;
  /** Роль персонала ПЛАНИКИ; null — обычный пользователь. */
  staffRole: StaffRole | null;
  /** Исполнители, в которых пользователь — действующий сотрудник. */
  contractorIds: string[];
}

export const IS_PUBLIC = 'planika:isPublic';
export const STAFF_ROLES = 'planika:staffRoles';

/** Эндпоинт доступен без входа. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Эндпоинт доступен только персоналу с одной из ролей. */
export const StaffOnly = (...roles: StaffRole[]) =>
  SetMetadata(STAFF_ROLES, roles.length ? roles : ['admin', 'platform_owner']);

export const CurrentAuth = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthContext => ctx.switchToHttp().getRequest().auth,
);
