export interface ScopeUser {
  id: string;
  role: "admin" | "staff" | string;
  name?: string | null;
  email?: string | null;
}

/**
 * Data Wall Helper
 * Admin gets full access (empty filter {}).
 * Staff is strictly limited to their own records ({ ownerId: user.id }).
 */
export function ownerScope(user: ScopeUser): { ownerId?: string } {
  if (user.role === "admin") {
    return {};
  }
  return { ownerId: user.id };
}
