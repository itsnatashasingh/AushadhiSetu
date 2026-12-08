import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/sign-in-form";
import {
  getPublicSupabaseEnv,
  SupabaseConfigurationError,
} from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your AushadhiSetu facility workspace.",
};

function SignInLoading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--mist)] px-4 py-10">
      <section
        aria-label="Checking sign-in status"
        className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-white p-8"
      >
        <p className="font-[family-name:var(--font-manrope)] text-lg font-bold text-[var(--navy)]">
          AushadhiSetu
        </p>
        <p className="mt-4 text-sm text-[var(--muted-foreground)]">
          Checking your sign-in status…
        </p>
      </section>
    </main>
  );
}

export default function SignInPage() {
  return (
    <Suspense fallback={<SignInLoading />}>
      <SignInContent />
    </Suspense>
  );
}

async function SignInContent() {
  try {
    getPublicSupabaseEnv();
  } catch (error) {
    if (error instanceof SupabaseConfigurationError) {
      return <SignInForm configurationError={error.message} />;
    }
    throw error;
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (data.user && !error) {
    redirect("/");
  }

  return (
    <SignInForm
      initialError={
        error?.name !== "AuthSessionMissingError" && error
          ? "Unable to verify the existing session. You can try signing in again."
          : undefined
      }
    />
  );
}
