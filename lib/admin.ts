import { ApiError, Ctx, can, isAdmin } from "./ctx";
export function requireAdmin(ctx: Ctx, perm = "settings.manage") {
  if (!isAdmin(ctx) && !can(ctx, perm)) throw new ApiError(403, "Only administrators can do this.");
}
