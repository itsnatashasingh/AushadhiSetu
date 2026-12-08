import { describe, expect, it } from "vitest";
import {
  aggregateInventoryByFacility,
  DatabaseQueryError,
  mapDatabaseRows,
  requireQueryData,
} from "./queries";
import {
  facilitySchema,
  inventoryBatchSchema,
  supplierSchema,
} from "./schemas";

const facilityId = "00000001-0000-4000-8000-000000000001";
const medicineId = "00000002-0000-4000-8000-000000000001";

function batch(overrides: Record<string, unknown> = {}) {
  return {
    id: "00000004-0000-4000-8000-000000000001",
    facility_id: facilityId,
    medicine_id: medicineId,
    batch_number: "SYN-LOT-1",
    manufactured_on: "2026-01-01",
    expires_on: "2027-01-01",
    quantity_on_hand: 10,
    unit_cost: 1.25,
    received_at: "2026-11-01T09:00:00.000Z",
    ...overrides,
  };
}

describe("database row mapping", () => {
  it("maps Supabase records to validated facility rows", () => {
    const facility = {
      id: facilityId,
      facility_code: "SYN-FAC-A",
      name: "Synthetic General Hospital",
      facility_type: "hospital",
      address: null,
      city: "Example City",
      region: "Example Region",
      country_code: "IN",
      timezone: "Asia/Kolkata",
      is_active: true,
    };

    expect(mapDatabaseRows(facilitySchema, [facility], "facilities")).toEqual([
      facility,
    ]);
  });

  it("rejects malformed rows rather than returning success-shaped data", () => {
    expect(() =>
      mapDatabaseRows(facilitySchema, [{ id: "not-a-uuid" }], "facilities"),
    ).toThrow(/Invalid facilities data returned by Supabase/);
  });

  it("maps and validates supplier rows for authenticated procurement matching", () => {
    const supplier = {
      id: "00000003-0000-4000-8000-000000000001",
      facility_id: facilityId,
      name: "Synthetic Medical Supply",
      supplier_code: "SYN-SUP-A",
      contact_email: null,
      contact_phone: null,
      is_active: true,
    };

    expect(mapDatabaseRows(supplierSchema, [supplier], "suppliers")).toEqual([
      supplier,
    ]);
    expect(() =>
      mapDatabaseRows(
        supplierSchema,
        [{ ...supplier, is_active: "active" }],
        "suppliers",
      ),
    ).toThrow(/Invalid suppliers data returned by Supabase/);
  });
});

describe("inventory aggregation", () => {
  it("sums batches and excludes expired quantity from usable stock", () => {
    const batches = [
      inventoryBatchSchema.parse(batch()),
      inventoryBatchSchema.parse(
        batch({
          id: "00000004-0000-4000-8000-000000000002",
          batch_number: "SYN-LOT-2",
          expires_on: "2026-11-30",
          quantity_on_hand: 4,
        }),
      ),
    ];

    expect(aggregateInventoryByFacility(batches, "2026-12-01")).toEqual([
      {
        facilityId,
        medicineId,
        quantityOnHand: 14,
        usableQuantity: 10,
        batchCount: 2,
        nearestExpiry: "2026-11-30",
      },
    ]);
  });
});

describe("inventory batch validation", () => {
  it("accepts positive stock with valid manufacturing and expiry dates", () => {
    expect(inventoryBatchSchema.safeParse(batch()).success).toBe(true);
  });

  it.each([
    ["UTC timestamp", "2026-11-15T09:00:00.000Z"],
    ["positive timezone offset", "2026-11-15T14:30:00+05:30"],
    ["negative timezone offset", "2026-11-15T04:00:00-05:00"],
  ])("accepts a valid received_at %s", (_description, receivedAt) => {
    expect(
      inventoryBatchSchema.safeParse(batch({ received_at: receivedAt }))
        .success,
    ).toBe(true);
  });

  it.each([
    "not-a-datetime",
    "2026-02-30T09:00:00.000Z",
  ])("rejects an invalid received_at value: %s", (receivedAt) => {
    expect(
      inventoryBatchSchema.safeParse(batch({ received_at: receivedAt }))
        .success,
    ).toBe(false);
  });

  it("rejects zero quantities and expiry dates before manufacture", () => {
    expect(
      inventoryBatchSchema.safeParse(batch({ quantity_on_hand: 0 })).success,
    ).toBe(false);
    expect(
      inventoryBatchSchema.safeParse(
        batch({
          manufactured_on: "2027-01-02",
          expires_on: "2027-01-01",
        }),
      ).success,
    ).toBe(false);
  });
});

describe("database query failures", () => {
  it("surfaces PostgREST errors with the failed operation", () => {
    let thrown: unknown;
    try {
      requireQueryData(
        {
          data: null,
          error: { code: "42501", message: "permission denied" },
        },
        "listing facilities",
      );
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(DatabaseQueryError);
    expect(thrown).toMatchObject({
      message: "Database query failed while listing facilities: permission denied",
      code: "42501",
    });
  });

  it("treats a missing result without a database error as a failure", () => {
    expect(() =>
      requireQueryData({ data: null, error: null }, "listing medicines"),
    ).toThrow("The query returned no result.");
  });
});
