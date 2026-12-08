"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function SignOutButton({
  className,
}: {
  className: string;
}) {
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function signOut() {
    setIsSigningOut(true);
    setErrorMessage(null);

    try {
      const { error } = await createSupabaseBrowserClient().auth.signOut();
      if (error) {
        setErrorMessage(error.message);
        return;
      }

      router.replace("/sign-in");
      router.refresh();
    } catch {
      setErrorMessage("Unable to reach Supabase Auth. Please try again.");
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={signOut}
        disabled={isSigningOut}
        className={className}
      >
        {isSigningOut ? "Signing out…" : "Sign out"}
      </button>
      {errorMessage && (
        <p role="alert" className="mt-2 max-w-56 text-xs text-[var(--critical)]">
          {errorMessage}
        </p>
      )}
    </div>
  );
}

export function AccountControls({ userEmail }: { userEmail: string }) {
  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <span
        title={userEmail}
        className="hidden max-w-40 truncate text-xs font-medium text-[var(--foreground)] md:block"
      >
        {userEmail}
      </span>
      <SignOutButton className="min-h-9 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold text-[var(--navy)] hover:bg-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)] disabled:cursor-wait disabled:opacity-60" />
    </div>
  );
}
