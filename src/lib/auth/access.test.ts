import { describe, expect, it } from "vitest";
import {
  getAuthSessionDecision,
  getProtectedRouteDecision,
  membershipHasRole,
  parseActiveMemberships,
  signInCredentialsSchema,
} from "./access";

const userId = "00000001-0000-4000-8000-000000000001";
const facilityId = "00000002-0000-4000-8000-000000000001";

function membership(
  role: "owner" | "admin" | "planner" | "viewer",
  overrides: Record<string, unknown> = {},
) {
  return {
    facility_id: facilityId,
    user_id: userId,
    role,
    is_active: true,
    ...overrides,
  };
}

describe("sign-in validation", () => {
  it("accepts a valid email and non-empty password", () => {
    expect(
      signInCredentialsSchema.safeParse({
        email: "viewer@example.test",
        password: "synthetic-password",
      }).success,
    ).toBe(true);
  });

  it("rejects malformed email and empty password", () => {
    expect(
      signInCredentialsSchema.safeParse({
        email: "not-an-email",
        password: "",
      }).success,
    ).toBe(false);
  });
});

describe("facility membership access", () => {
  it("distinguishes missing sessions from session verification errors", () => {
    expect(getAuthSessionDecision(false, "AuthSessionMissingError")).toBe(
      "sign-in",
    );
    expect(getAuthSessionDecision(false, "AuthRetryableFetchError")).toBe(
      "error",
    );
    expect(getAuthSessionDecision(true)).toBe("authenticated");
  });

  it("filters inactive and non-matching membership rows", () => {
    expect(
      parseActiveMemberships(
        [
          membership("viewer"),
          membership("admin", { is_active: false }),
          membership("owner", {
            user_id: "00000003-0000-4000-8000-000000000001",
          }),
        ],
        userId,
      ),
    ).toEqual([membership("viewer")]);
  });

  it("fails closed when membership data is malformed", () => {
    expect(() => parseActiveMemberships([{ role: "viewer" }], userId)).toThrow(
      "Supabase returned invalid facility membership data.",
    );
  });

  it("redirects unauthenticated and unassigned users and allows active members", () => {
    expect(getProtectedRouteDecision(false, [])).toBe("sign-in");
    expect(getProtectedRouteDecision(true, [])).toBe("access-denied");
    expect(
      getProtectedRouteDecision(true, parseActiveMemberships([membership("viewer")], userId)),
    ).toBe("allow");
  });

  it("keeps viewer permissions read-only and restricts administration to owner/admin", () => {
    const viewer = parseActiveMemberships([membership("viewer")], userId)[0];
    const planner = parseActiveMemberships([membership("planner")], userId)[0];
    const admin = parseActiveMemberships([membership("admin")], userId)[0];

    expect(membershipHasRole(viewer, ["owner", "admin", "planner"])).toBe(false);
    expect(membershipHasRole(planner, ["owner", "admin"])).toBe(false);
    expect(membershipHasRole(admin, ["owner", "admin"])).toBe(true);
  });
});
