import { SignOutButton } from "@/components/account-controls";

export default function AccessDeniedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--mist)] px-4 py-10">
      <section className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-white p-7 shadow-sm sm:p-9">
        <p className="mb-2 text-[10px] font-bold tracking-[0.13em] text-[#167985]">
          FACILITY ACCESS
        </p>
        <h1 className="font-[family-name:var(--font-manrope)] text-2xl font-bold text-[var(--navy)]">
          No active facility membership
        </h1>
        <p className="mt-3 text-sm leading-6 text-[var(--muted-foreground)]">
          Your account is signed in, but no active facility membership is available. Ask an
          administrator to provision your access. Facility data remains protected by database
          policies.
        </p>
        <SignOutButton className="mt-6 min-h-10 rounded-lg border border-[var(--border)] px-4 text-sm font-semibold text-[var(--navy)] hover:bg-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)] disabled:cursor-wait disabled:opacity-60" />
      </section>
    </main>
  );
}
