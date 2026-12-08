import { z } from "zod";

const publicSupabaseEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
});

export class SupabaseConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SupabaseConfigurationError";
  }
}

export function getPublicSupabaseEnv(
  environment: Record<string, string | undefined> = process.env,
) {
  const result = publicSupabaseEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: environment.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: environment.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });

  if (!result.success) {
    const invalidVariables = [...new Set(
      result.error.issues.map((issue) => issue.path.join(".")),
    )]
      .join(", ");

    throw new SupabaseConfigurationError(
      `Supabase is not configured. Set valid values for: ${invalidVariables}.`,
    );
  }

  return result.data;
}
