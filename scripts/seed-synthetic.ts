import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "../src/lib/database/types";
import { getPublicSupabaseEnv } from "../src/lib/env";
import { createSyntheticSeedData } from "../src/lib/synthetic-data";
import { validateSyntheticSeedData } from "../src/lib/validate-synthetic-data";
import { seedValuesEqual } from "../src/lib/seed-verification";

const seedEnvironmentSchema = z.object({
  SUPABASE_SECRET_KEY: z.string().min(1),
  SYNTHETIC_SEED_USER_ID: z.uuid().optional(),
});

const chunkSize = 500;

async function seedRows<T extends object>(
  table: string,
  rows: T[],
  rowKey: (row: T) => string,
  insert: (rows: T[]) => PromiseLike<{ error: { message: string } | null }>,
  verify: (rows: T[]) => Promise<T[]>,
) {
  for (let offset = 0; offset < rows.length; offset += chunkSize) {
    const chunk = rows.slice(offset, offset + chunkSize);
    const { error: insertError } = await insert(chunk);

    if (insertError) {
      throw new Error(
        `Could not seed ${table} rows ${offset + 1}-${offset + chunk.length}: ${insertError.message}`,
      );
    }

    const savedRows = await verify(chunk);
    const savedByKey = new Map(savedRows.map((row) => [rowKey(row), row]));

    for (const expected of chunk) {
      const key = rowKey(expected);
      const saved = savedByKey.get(key);

      if (!saved) {
        throw new Error(`Seed verification did not find ${table} row ${key}.`);
      }

      for (const [key, expectedValue] of Object.entries(expected)) {
        if (!seedValuesEqual(key, Reflect.get(saved, key), expectedValue)) {
          throw new Error(
            `Seed conflict in ${table} row ${rowKey(expected)}, field ${key}. Existing user data was not changed.`,
          );
        }
      }
    }
  }
}

async function seedMemberships(
  client: ReturnType<typeof createClient<Database>>,
  userId: string,
  facilityIds: string[],
) {
  const memberships = facilityIds.map((facilityId) => ({
    facility_id: facilityId,
    user_id: userId,
    role: "viewer" as const,
    is_active: true,
  }));
  const { error: insertError } = await client
    .from("facility_members")
    .upsert(memberships, {
      onConflict: "facility_id,user_id",
      ignoreDuplicates: true,
    });

  if (insertError) {
    throw new Error(`Could not add requested read-only seed memberships: ${insertError.message}`);
  }

  const { data, error: verifyError } = await client
    .from("facility_members")
    .select("facility_id, user_id, role, is_active")
    .eq("user_id", userId)
    .in("facility_id", facilityIds);

  if (verifyError) {
    throw new Error(`Could not verify seed memberships: ${verifyError.message}`);
  }

  const savedByFacility = new Map(
    (data ?? []).map((row) => [
      String(row.facility_id),
      { role: row.role, is_active: row.is_active },
    ]),
  );

  for (const membership of memberships) {
    const saved = savedByFacility.get(membership.facility_id);
    if (saved?.role !== "viewer" || saved.is_active !== true) {
      throw new Error(
        `Existing facility membership for ${membership.facility_id} does not match the requested read-only seed access. No membership was overwritten.`,
      );
    }
  }
}

async function main() {
  const publicEnvironment = getPublicSupabaseEnv();
  const seedEnvironment = seedEnvironmentSchema.safeParse(process.env);
  if (!seedEnvironment.success) {
    throw new Error(
      "Synthetic seeding requires SUPABASE_SECRET_KEY. SYNTHETIC_SEED_USER_ID is optional and must be an existing Supabase auth user UUID.",
    );
  }

  const data = createSyntheticSeedData();
  validateSyntheticSeedData(data);
  const client = createClient<Database>(
    publicEnvironment.NEXT_PUBLIC_SUPABASE_URL,
    seedEnvironment.data.SUPABASE_SECRET_KEY,
    {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    },
  );

  await seedRows(
    "facilities",
    data.facilities,
    (row) => row.id,
    (rows) => client.from("facilities").upsert(rows, { onConflict: "id", ignoreDuplicates: true }),
    async (rows) => {
      const { data: saved, error } = await client
        .from("facilities")
        .select("*")
        .in("id", rows.map((row) => row.id));
      if (error) throw new Error(`Could not verify seeded facilities: ${error.message}`);
      return saved ?? [];
    },
  );
  await seedRows(
    "medicines",
    data.medicines,
    (row) => row.id,
    (rows) => client.from("medicines").upsert(rows, { onConflict: "id", ignoreDuplicates: true }),
    async (rows) => {
      const { data: saved, error } = await client
        .from("medicines")
        .select("*")
        .in("id", rows.map((row) => row.id));
      if (error) throw new Error(`Could not verify seeded medicines: ${error.message}`);
      return saved ?? [];
    },
  );
  await seedRows(
    "suppliers",
    data.suppliers,
    (row) => row.id,
    (rows) => client.from("suppliers").upsert(rows, { onConflict: "id", ignoreDuplicates: true }),
    async (rows) => {
      const { data: saved, error } = await client
        .from("suppliers")
        .select("*")
        .in("id", rows.map((row) => row.id));
      if (error) throw new Error(`Could not verify seeded suppliers: ${error.message}`);
      return saved ?? [];
    },
  );
  await seedRows(
    "supplier_medicines",
    data.supplierMedicines,
    (row) => `${row.facility_id}:${row.supplier_id}:${row.medicine_id}`,
    (rows) =>
      client
        .from("supplier_medicines")
        .upsert(rows, {
          onConflict: "facility_id,supplier_id,medicine_id",
          ignoreDuplicates: true,
        }),
    async (rows) => {
      const { data: saved, error } = await client
        .from("supplier_medicines")
        .select("*")
        .in("facility_id", [...new Set(rows.map((row) => row.facility_id))]);
      if (error) {
        throw new Error(`Could not verify supplier medicine links: ${error.message}`);
      }
      const keys = new Set(rows.map((row) => `${row.supplier_id}:${row.medicine_id}`));
      return (saved ?? []).filter((row) => keys.has(`${row.supplier_id}:${row.medicine_id}`));
    },
  );
  await seedRows(
    "inventory_batches",
    data.inventoryBatches,
    (row) => row.id,
    (rows) =>
      client
        .from("inventory_batches")
        .upsert(rows, { onConflict: "id", ignoreDuplicates: true }),
    async (rows) => {
      const { data: saved, error } = await client
        .from("inventory_batches")
        .select("*")
        .in("id", rows.map((row) => row.id));
      if (error) {
        throw new Error(`Could not verify inventory batches: ${error.message}`);
      }
      return saved ?? [];
    },
  );
  await seedRows(
    "consumption_records",
    data.consumptionRecords,
    (row) => row.id,
    (rows) =>
      client
        .from("consumption_records")
        .upsert(rows, { onConflict: "id", ignoreDuplicates: true }),
    async (rows) => {
      const { data: saved, error } = await client
        .from("consumption_records")
        .select("*")
        .in("id", rows.map((row) => row.id));
      if (error) {
        throw new Error(`Could not verify consumption records: ${error.message}`);
      }
      return saved ?? [];
    },
  );

  if (seedEnvironment.data.SYNTHETIC_SEED_USER_ID) {
    await seedMemberships(
      client,
      seedEnvironment.data.SYNTHETIC_SEED_USER_ID,
      data.facilities.map((facility) => facility.id),
    );
  }

  console.info(
    `Synthetic seed verified: ${data.facilities.length} facilities, ${data.medicines.length} medicines, ${data.suppliers.length} suppliers, ${data.inventoryBatches.length} inventory batches, and ${data.consumptionRecords.length} consumption records.`,
  );
  if (!seedEnvironment.data.SYNTHETIC_SEED_USER_ID) {
    console.info(
      "No facility memberships were created. Add memberships through an authorized workflow before querying data as an authenticated user.",
    );
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Synthetic seed failed unexpectedly.",
  );
  process.exitCode = 1;
});
