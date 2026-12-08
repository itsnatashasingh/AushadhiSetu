import { Suspense } from "react";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import {
  getAuthSessionDecision,
  getProtectedRouteDecision,
  parseActiveMemberships,
} from "@/lib/auth/access";
import {
  getPublicSupabaseEnv,
  SupabaseConfigurationError,
} from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function AccessNotice({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl items-center px-5 py-12">
      <section role="alert" className="w-full rounded-2xl border border-[var(--border)] bg-white p-7 shadow-sm">
        <p className="mb-2 text-[10px] font-bold tracking-[0.13em] text-[#167985]">
          SECURE WORKSPACE
        </p>
        <h1 className="font-[family-name:var(--font-manrope)] text-xl font-bold text-[var(--navy)]">
          {title}
        </h1>
        <p className="mt-3 text-sm leading-6 text-[var(--muted-foreground)]">
          {description}
        </p>
      </section>
    </main>
  );
}

export default function ProtectedLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <AccessNotice
          title="Checking account access"
          description="Verifying your session and facility memberships."
        />
      }
    >
      <AuthenticatedWorkspace>{children}</AuthenticatedWorkspace>
    </Suspense>
  );
}

async function AuthenticatedWorkspace({
  children,
}: {
  children: ReactNode;
}) {
  await connection();

  try {
    getPublicSupabaseEnv();
  } catch (error) {
    if (error instanceof SupabaseConfigurationError) {
      return (
        <AccessNotice
          title="Authentication is not configured"
          description={error.message}
        />
      );
    }
    throw error;
  }

  const supabase = await createSupabaseServerClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  const sessionDecision = getAuthSessionDecision(
    Boolean(authData.user),
    authError?.name,
  );

  if (sessionDecision === "sign-in") {
    redirect("/sign-in");
  }
  if (sessionDecision === "error" || authError || !authData.user) {
    console.error("Could not verify the authenticated application session.");
    return (
      <AccessNotice
        title="Your session could not be verified"
        description="Refresh the page or sign in again. Protected facility data was not loaded."
      />
    );
  }
  if (!authData.user) {
    redirect("/sign-in");
  }

  const { data: membershipRows, error: membershipError } = await supabase
    .from("facility_members")
    .select("facility_id, user_id, role, is_active")
    .eq("user_id", authData.user.id)
    .eq("is_active", true);

  if (membershipError) {
    console.error("Could not verify active facility memberships.");
    return (
      <AccessNotice
        title="Facility access could not be verified"
        description="Protected facility data was not loaded. Refresh the page or contact an administrator."
      />
    );
  }

  let memberships;
  try {
    memberships = parseActiveMemberships(membershipRows, authData.user.id);
  } catch {
    console.error("Supabase returned invalid facility membership data.");
    return (
      <AccessNotice
        title="Facility access could not be verified"
        description="Protected facility data was not loaded. Contact an administrator."
      />
    );
  }

  const decision = getProtectedRouteDecision(true, memberships);
  if (decision === "access-denied") {
    redirect("/access-denied");
  }

  return (
    <AppShell userEmail={authData.user.email ?? "Signed-in user"}>
      {children}
    </AppShell>
  );
}
