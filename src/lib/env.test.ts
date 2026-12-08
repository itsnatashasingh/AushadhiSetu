import { describe, expect, it } from "vitest";
import {
  getPublicSupabaseEnv,
  SupabaseConfigurationError,
} from "./env";

describe("Supabase environment validation", () => {
  it("lists missing required public variables without exposing values", () => {
    expect(() => getPublicSupabaseEnv({})).toThrowError(
      expect.objectContaining({
        name: "SupabaseConfigurationError",
        message:
          "Supabase is not configured. Set valid values for: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY.",
      }) satisfies SupabaseConfigurationError,
    );
  });

  it("accepts a project URL and publishable/anon key", () => {
    expect(
      getPublicSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "https://synthetic-project.supabase.co",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic-public-key",
      }),
    ).toEqual({
      NEXT_PUBLIC_SUPABASE_URL: "https://synthetic-project.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic-public-key",
    });
  });
});
