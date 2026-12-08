import { z } from "zod";

export const signInCredentialsSchema = z.object({
  email: z.email(),
  password: z.string().min(1, "Enter your password."),
});

export const facilityRoleSchema = z.enum([
  "owner",
  "admin",
  "planner",
  "viewer",
]);

export const facilityMembershipSchema = z.object({
  facility_id: z.uuid(),
  user_id: z.uuid(),
  role: facilityRoleSchema,
  is_active: z.boolean(),
});

export type FacilityRole = z.infer<typeof facilityRoleSchema>;
export type FacilityMembership = z.infer<typeof facilityMembershipSchema>;

export function parseActiveMemberships(
  rows: unknown,
  userId: string,
): FacilityMembership[] {
  const result = z.array(facilityMembershipSchema).safeParse(rows);
  if (!result.success) {
    throw new Error("Supabase returned invalid facility membership data.");
  }

  return result.data.filter(
    (membership) =>
      membership.user_id === userId && membership.is_active,
  );
}

export function membershipHasRole(
  membership: FacilityMembership,
  allowedRoles: readonly FacilityRole[],
): boolean {
  return membership.is_active && allowedRoles.includes(membership.role);
}

export function getProtectedRouteDecision(
  hasVerifiedUser: boolean,
  memberships: readonly FacilityMembership[],
): "sign-in" | "access-denied" | "allow" {
  if (!hasVerifiedUser) {
    return "sign-in";
  }
  return memberships.length > 0 ? "allow" : "access-denied";
}

export function getAuthSessionDecision(
  hasVerifiedUser: boolean,
  errorName?: string,
): "sign-in" | "error" | "authenticated" {
  if (errorName && errorName !== "AuthSessionMissingError") {
    return "error";
  }
  return hasVerifiedUser ? "authenticated" : "sign-in";
}
