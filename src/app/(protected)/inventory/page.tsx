import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { AlertCircle, Boxes, CalendarClock, Database } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getPublicSupabaseEnv, SupabaseConfigurationError } from "@/lib/env";
import { membershipHasRole, parseActiveMemberships } from "@/lib/auth/access";
import {
  fetchInventoryBatches,
  listFacilities,
  listMedicines,
} from "@/lib/database/queries";
import { formatDateOnly } from "@/lib/date-format";
import { ReceiveStockForm } from "@/components/inventory/receive-stock-form";
import type { Facility, InventoryBatch, Medicine } from "@/lib/database/schemas";

export const metadata: Metadata = {
  title: "Inventory",
  description: "Batch-level medicine inventory visible to your facility account.",
};

type InventoryData = {
  facilities: Facility[];
  medicines: Medicine[];
  batches: InventoryBatch[];
  receivingFacilities: Pick<Facility, "id" | "name">[];
};

function InventoryLoading() {
  return (
    <div aria-label="Loading inventory" className="space-y-5">
      <div className="h-8 w-56 rounded bg-[var(--mist)]" />
      <div className="h-20 rounded-xl border border-[var(--border)] bg-white" />
      <div className="h-64 rounded-xl border border-[var(--border)] bg-white" />
    </div>
  );
}

function InventoryNotice({
  title,
  description,
  icon,
  isError = false,
}: {
  title: string;
  description: string;
  icon: "database" | "error";
  isError?: boolean;
}) {
  const Icon = icon === "error" ? AlertCircle : Database;

  return (
    <section
      role={isError ? "alert" : undefined}
      className="rounded-xl border border-[var(--border)] bg-white p-6 sm:p-8"
    >
      <span className="mb-4 flex size-10 items-center justify-center rounded-xl bg-[var(--mist)] text-[#188494]">
        <Icon aria-hidden="true" size={19} />
      </span>
      <h2 className="font-[family-name:var(--font-heading)] text-base font-bold text-[var(--navy)]">
        {title}
      </h2>
      <p className="mt-2 max-w-2xl whitespace-pre-line text-sm leading-6 text-[var(--muted-foreground)]">
        {description}
      </p>
    </section>
  );
}

function InventoryTable({ data }: { data: InventoryData }) {
  const facilityNames = new Map(
    data.facilities.map((facility) => [facility.id, facility.name]),
  );
  const medicineById = new Map(data.medicines.map((medicine) => [medicine.id, medicine]));

  if (!data.facilities.length) {
    return (
      <InventoryNotice
        title="No facilities are available to this account"
        description="No facility records are visible under the current access policies. Confirm that the migration is applied, sign in with an authorized account, and provision facility membership."
        icon="database"
      />
    );
  }

  if (!data.batches.length) {
    return (
      <InventoryNotice
        title="No inventory batches found"
        description="Facility access is available, but there are no inventory batches to display yet."
        icon="database"
      />
    );
  }

  return (
    <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-white">
      <div className="flex flex-col gap-3 border-b border-[var(--border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
            Inventory batches
          </h2>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
            Records returned for facilities accessible to your account.
          </p>
        </div>
        <span className="w-fit rounded-full bg-[var(--mist)] px-3 py-1 text-xs font-medium text-[#315d64]">
          {data.batches.length} {data.batches.length === 1 ? "batch" : "batches"}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[780px] border-collapse text-left text-xs">
          <thead className="bg-[#f7fafb] text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--muted-foreground)]">
            <tr>
              <th scope="col" className="px-5 py-3">Medicine</th>
              <th scope="col" className="px-4 py-3">Facility</th>
              <th scope="col" className="px-4 py-3">Batch</th>
              <th scope="col" className="px-4 py-3 text-right">On hand</th>
              <th scope="col" className="px-5 py-3">Expires</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {data.batches.map((batch) => {
              const medicine = medicineById.get(batch.medicine_id);
              const expired = batch.expires_on < new Date().toISOString().slice(0, 10);

              return (
                <tr key={batch.id} className="hover:bg-[#f9fbfc]">
                  <td className="px-5 py-3.5">
                    <span className="font-medium text-[var(--foreground)]">
                      {medicine?.generic_name ?? "Unknown medicine"}
                    </span>
                    <span className="mt-1 block text-[10px] text-[var(--muted-foreground)]">
                      {[medicine?.strength, medicine?.dosage_form].filter(Boolean).join(" · ")}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-[var(--foreground)]">
                    {facilityNames.get(batch.facility_id) ?? "Unknown facility"}
                  </td>
                  <td className="px-4 py-3.5 font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted-foreground)]">
                    {batch.batch_number}
                  </td>
                  <td className="px-4 py-3.5 text-right font-[family-name:var(--font-mono)] text-[var(--foreground)]">
                    {batch.quantity_on_hand.toLocaleString()} {medicine?.unit_of_measure ?? ""}
                  </td>
                  <td className="px-5 py-3.5">
                    <span className={`inline-flex items-center gap-1.5 ${expired ? "text-[var(--critical)]" : "text-[var(--foreground)]"}`}>
                      <CalendarClock aria-hidden="true" size={13} />
                      {formatDateOnly(batch.expires_on)}
                      {expired && <span className="text-[10px] font-semibold">Expired</span>}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

async function InventoryContent() {
  await connection();

  try {
    getPublicSupabaseEnv();
  } catch (error) {
    if (error instanceof SupabaseConfigurationError) {
      return (
        <InventoryNotice
          title="Supabase configuration is required"
          description={`${error.message}\nCopy .env.example to .env.local and set the project URL and publishable/anon key.`}
          icon="database"
        />
      );
    }
    throw error;
  }

  let data: InventoryData;
  try {
    const client = await createSupabaseServerClient();
    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      throw new Error(
        authError
          ? "Could not verify the authenticated user for inventory access."
          : "An authenticated session is required for inventory access.",
      );
    }

    const [facilities, medicines, batches, membershipResult] = await Promise.all([
      listFacilities(client),
      listMedicines(client),
      fetchInventoryBatches({}, client),
      client
        .from("facility_members")
        .select("facility_id, user_id, role, is_active")
        .eq("user_id", authData.user.id)
        .eq("is_active", true),
    ]);
    if (membershipResult.error) {
      throw new Error("Could not verify facility permissions for stock receiving.");
    }
    const memberships = parseActiveMemberships(
      membershipResult.data,
      authData.user.id,
    );
    const permittedFacilityIds = new Set(
      memberships
        .filter((membership) =>
          membershipHasRole(membership, ["owner", "admin", "planner"]),
        )
        .map(({ facility_id }) => facility_id),
    );
    data = {
      facilities,
      medicines,
      batches,
      receivingFacilities: facilities
        .filter(
          (facility) =>
            facility.is_active && permittedFacilityIds.has(facility.id),
        )
        .map(({ id, name }) => ({ id, name })),
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The inventory query failed unexpectedly.";
    return (
      <InventoryNotice
        title="Inventory could not be loaded"
        description={`${message}\nCheck Supabase connectivity, migration status, authentication, and row-level access policies.`}
        icon="error"
        isError
      />
    );
  }

  return (
    <div className="space-y-5">
      <ReceiveStockForm
        facilities={data.receivingFacilities}
        medicines={data.medicines.map((medicine) => ({
          id: medicine.id,
          name: medicine.generic_name,
          strength: medicine.strength,
          dosage_form: medicine.dosage_form,
          unit_of_measure: medicine.unit_of_measure,
        }))}
      />
      <InventoryTable data={data} />
    </div>
  );
}

export default function InventoryPage() {
  return (
    <div className="space-y-7">
      <div>
        <p className="mb-2 text-[10px] font-bold tracking-[0.13em] text-[#167985]">
          SUPPLY RECORDS
        </p>
        <h1 className="font-[family-name:var(--font-heading)] text-[30px] font-bold tracking-[-0.04em] text-[var(--navy)]">
          Inventory
        </h1>
        <p className="mt-2 text-sm leading-6 text-[var(--muted-foreground)]">
          Batch-level stock returned from your connected Supabase project.
        </p>
      </div>
      <Suspense fallback={<InventoryLoading />}>
        <InventoryContent />
      </Suspense>
      <p className="flex items-start gap-2 text-[11px] leading-5 text-[var(--muted-foreground)]">
        <Boxes aria-hidden="true" size={14} className="mt-0.5 shrink-0" />
        Inventory is prototype information only. Verify batch, expiry and availability details at the source before operational use.
      </p>
    </div>
  );
}
