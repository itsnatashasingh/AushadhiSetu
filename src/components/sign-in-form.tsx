"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signInCredentialsSchema } from "@/lib/auth/access";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function SignInForm({
  configurationError,
  initialError,
}: {
  configurationError?: string;
  initialError?: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(initialError ?? null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const result = signInCredentialsSchema.safeParse({ email, password });
    if (!result.success) {
      setErrorMessage(result.error.issues[0]?.message ?? "Check your sign-in details.");
      return;
    }
    if (configurationError) {
      setErrorMessage(configurationError);
      return;
    }

    setIsSubmitting(true);
    try {
      const { data, error } = await createSupabaseBrowserClient().auth.signInWithPassword(
        result.data,
      );
      if (error) {
        setErrorMessage(error.message);
        return;
      }
      if (!data.session) {
        setErrorMessage("Supabase Auth did not establish a session. Please try again.");
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setErrorMessage("Unable to reach Supabase Auth. Check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--mist)] px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-white p-6 shadow-sm sm:p-8">
        <Link
          href="/sign-in"
          className="font-[family-name:var(--font-manrope)] text-lg font-bold tracking-[-0.04em] text-[var(--navy)]"
        >
          AushadhiSetu
        </Link>
        <p className="mt-1 text-[10px] font-semibold tracking-[0.12em] text-[#167985]">
          BRIDGING SUPPLY. PREVENTING SHORTAGES.
        </p>
        <h1 className="mt-8 font-[family-name:var(--font-manrope)] text-2xl font-bold tracking-[-0.03em] text-[var(--navy)]">
          Sign in
        </h1>
        <p className="mt-2 text-sm leading-6 text-[var(--muted-foreground)]">
          Sign in with an account provisioned for your healthcare facility.
        </p>

        {(configurationError || errorMessage) && (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-[#f0caca] bg-[#fff7f7] px-3 py-2.5 text-sm text-[var(--critical)]"
          >
            {errorMessage ?? configurationError}
          </div>
        )}

        <form className="mt-6 space-y-4" onSubmit={submit} noValidate>
          <div>
            <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-[var(--foreground)]">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-[var(--border)] px-3 text-sm outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-[var(--teal)]/20"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1.5 block text-xs font-semibold text-[var(--foreground)]">
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-[var(--border)] px-3 text-sm outline-none focus:border-[var(--teal)] focus:ring-2 focus:ring-[var(--teal)]/20"
            />
          </div>
          <button
            type="submit"
            disabled={isSubmitting || Boolean(configurationError)}
            className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[var(--navy)] px-4 text-sm font-semibold text-white hover:bg-[#193a55] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="mt-5 text-xs leading-5 text-[var(--muted-foreground)]">
          Account registration is managed by your Supabase administrator.
        </p>
      </section>
    </main>
  );
}
