import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database/types";
import {
  fetchConsumptionHistory,
  fetchInventoryBatches,
  listFacilities,
  listMedicines,
} from "../database/queries";
import { createSupabaseServerClient } from "../supabase/server";
import { createSyntheticSeedData } from "../synthetic-data";
import { verifyPersistedSyntheticFixture } from "./verify-persisted";

vi.mock("server-only", () => ({}));

vi.mock("../supabase/server", () => ({
  createSupabaseServerClient: vi.fn(),
}));

vi.mock("../database/queries", () => ({
  fetchConsumptionHistory: vi.fn(),
  fetchInventoryBatches: vi.fn(),
  listFacilities: vi.fn(),
  listMedicines: vi.fn(),
}));

const expected = createSyntheticSeedData();
const getUser = vi.fn();
const authenticatedClient = {
  auth: { getUser },
} as unknown as SupabaseClient<Database>;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(createSupabaseServerClient).mockResolvedValue(authenticatedClient);
  getUser.mockResolvedValue({
    data: { user: { id: "authenticated-user" } },
    error: null,
  });
  vi.mocked(listFacilities).mockResolvedValue(expected.facilities);
  vi.mocked(listMedicines).mockResolvedValue(expected.medicines);
  vi.mocked(fetchInventoryBatches).mockImplementation(async (options = {}) =>
    expected.inventoryBatches.filter((batch) => batch.facility_id === options.facilityId),
  );
  vi.mocked(fetchConsumptionHistory).mockImplementation(async (facilityId) =>
    expected.consumptionRecords.filter((record) => record.facility_id === facilityId),
  );
});

describe("authenticated persisted synthetic fixture verification", () => {
  it("verifies all persisted fixture rows through the authenticated query helpers", async () => {
    const report = await verifyPersistedSyntheticFixture();

    expect(report.status).toBe("verified");
    expect(report.readOnly).toBe(true);
    expect(report.readsComplete).toBe(true);
    expect(report.retrievedCounts).toEqual({
      facilities: 8,
      medicines: 20,
      combinations: 160,
      consumptionRecords: 14400,
      inventoryBatches: 163,
    });
    expect(report.dateCoverage.missingExpectedDates).toEqual([]);
    expect(report.dateCoverage.unexpectedDates).toEqual([]);
    expect(report).not.toHaveProperty("verifiedFixture");
    expect(fetchInventoryBatches).toHaveBeenCalledTimes(8);
    expect(fetchConsumptionHistory).toHaveBeenCalledTimes(8);
    expect(fetchConsumptionHistory).toHaveBeenCalledWith(
      expected.facilities[0].id,
      {},
      authenticatedClient,
    );
  });

  it("returns fixture rows to the forecasting service only after full verification", async () => {
    const report = await verifyPersistedSyntheticFixture(undefined, {
      includeVerifiedFixture: true,
    });

    expect(report.status).toBe("verified");
    expect(report.verifiedFixture).toMatchObject({
      facilities: expected.facilities,
      medicines: expected.medicines,
      inventoryBatches: expected.inventoryBatches,
      consumptionRecords: expected.consumptionRecords,
    });
  });

  it("does not interpret facilities hidden by RLS as missing fixture rows", async () => {
    vi.mocked(listFacilities).mockResolvedValue(expected.facilities.slice(0, 7));

    const report = await verifyPersistedSyntheticFixture();

    expect(report.status).toBe("access_incomplete");
    expect(report.verification).toBeNull();
    expect(report.access.visibleExpectedFacilities).toBe(7);
    expect(report.access.inaccessibleOrUnavailableFacilityIds).toHaveLength(1);
    expect(report.retrievedCounts.consumptionRecords).toBeNull();
    expect(fetchInventoryBatches).not.toHaveBeenCalled();
    expect(fetchConsumptionHistory).not.toHaveBeenCalled();
  });

  it("withholds verification when a paginated table read fails", async () => {
    vi.mocked(fetchConsumptionHistory).mockImplementation(async (facilityId) => {
      if (facilityId === expected.facilities[0].id) {
        throw new Error("permission denied");
      }
      return expected.consumptionRecords.filter(
        (record) => record.facility_id === facilityId,
      );
    });

    const report = await verifyPersistedSyntheticFixture();

    expect(report.status).toBe("query_incomplete");
    expect(report.readsComplete).toBe(false);
    expect(report.verification).toBeNull();
    expect(report.queryFailures).toContainEqual(
      expect.objectContaining({
        operation: "fetching consumption history for fixture verification",
        facilityId: expected.facilities[0].id,
        message: "permission denied",
      }),
    );
    expect(report.retrievedCounts.consumptionRecords).toBe(12600);
  });

  it("requires a verified authenticated user before querying fixture tables", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });

    const report = await verifyPersistedSyntheticFixture();

    expect(report.status).toBe("unauthenticated");
    expect(report.verification).toBeNull();
    expect(listFacilities).not.toHaveBeenCalled();
    expect(listMedicines).not.toHaveBeenCalled();
  });

  it("reports authentication verification errors without querying fixture tables", async () => {
    getUser.mockResolvedValue({
      data: { user: null },
      error: new Error("Auth service unavailable"),
    });

    const report = await verifyPersistedSyntheticFixture();

    expect(report.status).toBe("authentication_error");
    expect(report.queryFailures[0].message).toContain("Auth service unavailable");
    expect(listFacilities).not.toHaveBeenCalled();
  });
});
