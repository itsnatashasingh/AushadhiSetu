import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBrowserClient } from "@supabase/ssr";
import { createSupabaseBrowserClient } from "./client";
import { SupabaseConfigurationError } from "../env";

vi.mock("@supabase/ssr", () => ({
  createBrowserClient: vi.fn(),
}));

const publicUrl = "https://synthetic-project.supabase.co";
const publicKey = "synthetic-publishable-key";

describe("Supabase browser client configuration", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", publicUrl);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", publicKey);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("initializes with the configured public URL and anon key", () => {
    createSupabaseBrowserClient();

    expect(createBrowserClient).toHaveBeenCalledWith(publicUrl, publicKey);
  });

  it("reports a clear configuration error when the URL is missing", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");

    expect(createSupabaseBrowserClient).toThrowError(
      expect.objectContaining({
        name: "SupabaseConfigurationError",
        message:
          "Supabase is not configured. Set valid values for: NEXT_PUBLIC_SUPABASE_URL.",
      }) satisfies SupabaseConfigurationError,
    );
    expect(createBrowserClient).not.toHaveBeenCalled();
  });

  it("reports a clear configuration error when the anon key is missing", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    expect(createSupabaseBrowserClient).toThrowError(
      expect.objectContaining({
        name: "SupabaseConfigurationError",
        message:
          "Supabase is not configured. Set valid values for: NEXT_PUBLIC_SUPABASE_ANON_KEY.",
      }) satisfies SupabaseConfigurationError,
    );
    expect(createBrowserClient).not.toHaveBeenCalled();
  });
});
