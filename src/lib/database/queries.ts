import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "../supabase/server";
import {
  consumptionRecordSchema,
  facilitySchema,
  inventoryBatchSchema,
  medicineSchema,
  supplierSchema,
  supplierMedicineSchema,
  type ConsumptionRecord,
  type Facility,
  type InventoryBatch,
  type Medicine,
  type Supplier,
  type SupplierMedicine,
} from "./schemas";
import { z } from "zod";
import type { Database } from "./types";

type QueryClient = Pick<SupabaseClient<Database>, "from">;

const facilityColumns =
  "id, facility_code, name, facility_type, address, city, region, country_code, timezone, is_active";
const medicineColumns =
  "id, generic_name, brand_name, strength, dosage_form, unit_of_measure, atc_code";
const batchColumns =
  "id, facility_id, medicine_id, batch_number, manufactured_on, expires_on, quantity_on_hand, unit_cost, received_at";
const consumptionColumns =
  "id, facility_id, medicine_id, recorded_on, quantity, source, source_reference";
const supplierMedicineColumns =
  "facility_id, supplier_id, medicine_id, lead_time_days, unit_cost";
const supplierColumns =
  "id, facility_id, name, supplier_code, contact_email, contact_phone, is_active";

export class DatabaseQueryError extends Error {
  constructor(operation: string, message: string, public readonly code?: string) {
    super(`Database query failed while ${operation}: ${message}`);
    this.name = "DatabaseQueryError";
  }
}

export class DatabaseMappingError extends Error {
  constructor(entity: string, message: string) {
    super(`Invalid ${entity} data returned by Supabase: ${message}`);
    this.name = "DatabaseMappingError";
  }
}

export function requireQueryData<T>(
  result: {
    data: T | null;
    error: { message: string; code?: string } | null;
  },
  operation: string,
): T {
  if (result.error) {
    throw new DatabaseQueryError(
      operation,
      result.error.message,
      result.error.code,
    );
  }

  if (result.data === null) {
    throw new DatabaseQueryError(operation, "The query returned no result.");
  }

  return result.data;
}

export function mapDatabaseRows<T>(
  schema: z.ZodType<T>,
  rows: unknown,
  entity: string,
): T[] {
  const parsed = z.array(schema).safeParse(rows);

  if (!parsed.success) {
    throw new DatabaseMappingError(
      entity,
      parsed.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; "),
    );
  }

  return parsed.data;
}

async function getQueryClient(client?: QueryClient): Promise<QueryClient> {
  return client ?? (await createSupabaseServerClient());
}

export async function listFacilities(
  client?: QueryClient,
): Promise<Facility[]> {
  const supabase = await getQueryClient(client);
  const result = await supabase
    .from("facilities")
    .select(facilityColumns)
    .order("name");

  return mapDatabaseRows(
    facilitySchema,
    requireQueryData(result, "listing facilities"),
    "facilities",
  );
}

export async function listMedicines(
  client?: QueryClient,
): Promise<Medicine[]> {
  const supabase = await getQueryClient(client);
  const result = await supabase
    .from("medicines")
    .select(medicineColumns)
    .order("generic_name");

  return mapDatabaseRows(
    medicineSchema,
    requireQueryData(result, "listing medicines"),
    "medicines",
  );
}

export async function listSupplierMedicineAvailability(
  facilityId?: string,
  client?: QueryClient,
): Promise<SupplierMedicine[]> {
  const supabase = await getQueryClient(client);
  const pageSize = 500;
  const availability: SupplierMedicine[] = [];

  for (let offset = 0; ; offset += pageSize) {
    let query = supabase
      .from("supplier_medicines")
      .select(supplierMedicineColumns)
      .order("lead_time_days")
      .order("supplier_id")
      .order("medicine_id")
      .range(offset, offset + pageSize - 1);

    if (facilityId) query = query.eq("facility_id", facilityId);

    const result = await query;
    const page = mapDatabaseRows(
      supplierMedicineSchema,
      requireQueryData(result, "listing supplier medicine availability"),
      "supplier medicine availability",
    );
    availability.push(...page);

    if (page.length < pageSize) return availability;
  }
}

export async function listSuppliers(
  facilityId?: string,
  client?: QueryClient,
): Promise<Supplier[]> {
  const supabase = await getQueryClient(client);
  const pageSize = 500;
  const suppliers: Supplier[] = [];

  for (let offset = 0; ; offset += pageSize) {
    let query = supabase
      .from("suppliers")
      .select(supplierColumns)
      .order("name")
      .order("id")
      .range(offset, offset + pageSize - 1);

    if (facilityId) query = query.eq("facility_id", facilityId);

    const result = await query;
    const page = mapDatabaseRows(
      supplierSchema,
      requireQueryData(result, "listing suppliers"),
      "suppliers",
    );
    suppliers.push(...page);

    if (page.length < pageSize) return suppliers;
  }
}

export async function fetchInventoryBatches(
  options: {
    facilityId?: string;
    expiresOnOrBefore?: string;
    expiresOnOrAfter?: string;
  } = {},
  client?: QueryClient,
): Promise<InventoryBatch[]> {
  const supabase = await getQueryClient(client);
  const pageSize = 500;
  const batches: InventoryBatch[] = [];

  for (let offset = 0; ; offset += pageSize) {
    let query = supabase
      .from("inventory_batches")
      .select(batchColumns)
      .order("expires_on")
      .order("batch_number")
      .order("id")
      .range(offset, offset + pageSize - 1);

    if (options.facilityId) {
      query = query.eq("facility_id", options.facilityId);
    }
    if (options.expiresOnOrBefore) {
      query = query.lte("expires_on", options.expiresOnOrBefore);
    }
    if (options.expiresOnOrAfter) {
      query = query.gte("expires_on", options.expiresOnOrAfter);
    }

    const result = await query;
    const page = mapDatabaseRows(
      inventoryBatchSchema,
      requireQueryData(result, "fetching inventory batches"),
      "inventory batches",
    );
    batches.push(...page);

    if (page.length < pageSize) {
      return batches;
    }
  }
}

export type FacilityMedicineInventory = {
  facilityId: string;
  medicineId: string;
  quantityOnHand: number;
  usableQuantity: number;
  batchCount: number;
  nearestExpiry: string;
};

export function aggregateInventoryByFacility(
  batches: InventoryBatch[],
  asOfDate: string,
): FacilityMedicineInventory[] {
  const totals = new Map<string, FacilityMedicineInventory>();

  for (const batch of batches) {
    const key = `${batch.facility_id}:${batch.medicine_id}`;
    const current = totals.get(key);
    const usableQuantity =
      batch.expires_on >= asOfDate ? batch.quantity_on_hand : 0;

    if (current) {
      current.quantityOnHand += batch.quantity_on_hand;
      current.usableQuantity += usableQuantity;
      current.batchCount += 1;
      if (batch.expires_on < current.nearestExpiry) {
        current.nearestExpiry = batch.expires_on;
      }
    } else {
      totals.set(key, {
        facilityId: batch.facility_id,
        medicineId: batch.medicine_id,
        quantityOnHand: batch.quantity_on_hand,
        usableQuantity,
        batchCount: 1,
        nearestExpiry: batch.expires_on,
      });
    }
  }

  return [...totals.values()];
}

export async function fetchInventoryByFacility(
  facilityId: string,
  asOfDate = new Date().toISOString().slice(0, 10),
  client?: QueryClient,
): Promise<FacilityMedicineInventory[]> {
  const batches = await fetchInventoryBatches({ facilityId }, client);
  return aggregateInventoryByFacility(batches, asOfDate);
}

export async function fetchConsumptionHistory(
  facilityId: string,
  options: {
    medicineId?: string;
    fromDate?: string;
    toDate?: string;
  } = {},
  client?: QueryClient,
): Promise<ConsumptionRecord[]> {
  const supabase = await getQueryClient(client);
  const pageSize = 500;
  const records: ConsumptionRecord[] = [];

  for (let offset = 0; ; offset += pageSize) {
    let query = supabase
      .from("consumption_records")
      .select(consumptionColumns)
      .eq("facility_id", facilityId)
      .order("recorded_on", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (options.medicineId) {
      query = query.eq("medicine_id", options.medicineId);
    }
    if (options.fromDate) {
      query = query.gte("recorded_on", options.fromDate);
    }
    if (options.toDate) {
      query = query.lte("recorded_on", options.toDate);
    }

    const result = await query;
    const page = mapDatabaseRows(
      consumptionRecordSchema,
      requireQueryData(result, "fetching consumption history"),
      "consumption records",
    );
    records.push(...page);

    if (page.length < pageSize) {
      return records;
    }
  }
}

export async function fetchExpiryInformation(
  throughDate: string,
  facilityId?: string,
  client?: QueryClient,
): Promise<InventoryBatch[]> {
  return fetchInventoryBatches(
    {
      facilityId,
      expiresOnOrAfter: new Date().toISOString().slice(0, 10),
      expiresOnOrBefore: throughDate,
    },
    client,
  );
}
