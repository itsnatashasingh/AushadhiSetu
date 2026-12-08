import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";
import type {
  ConsumptionRecord,
  Facility,
  InventoryBatch,
  Medicine,
} from "../database/schemas";
import {
  fetchConsumptionHistory,
  fetchInventoryBatches,
  listFacilities,
  listMedicines,
} from "../database/queries";
import { createSupabaseServerClient } from "../supabase/server";
import { createSyntheticSeedData } from "../synthetic-data";
import {
  verifyPersistedSyntheticFixture,
  type PersistedFixtureVerificationReport,
} from "../synthetic-fixtures/verify-persisted";
import type { FixtureVerificationResult } from "../synthetic-fixtures/verify";
import {
  ForecastAuthenticationError,
  getAuthenticatedStockoutForecastDashboard,
  getAuthenticatedStockoutForecasts,
} from "./service";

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

vi.mock("../synthetic-fixtures/verify-persisted", () => ({
  verifyPersistedSyntheticFixture: vi.fn(),
}));

const userId = "00000000-0000-4000-8000-000000000001";
const facilityIdOne = "00000001-0000-4000-8000-000000000001";
const facilityIdTwo = "00000001-0000-4000-8000-000000000002";
const inactiveFacilityId = "00000001-0000-4000-8000-000000000003";
const medicineIdOne = "00000002-0000-4000-8000-000000000001";
const medicineIdTwo = "00000002-0000-4000-8000-000000000002";
const asOfDate = "2026-12-05";

const facilities: Facility[] = [
  {
    id: facilityIdOne,
    facility_code: "FAC-ONE",
    name: "Facility One",
    facility_type: "hospital",
    address: null,
    city: null,
    region: null,
    country_code: "IN",
    timezone: "Asia/Kolkata",
    is_active: true,
  },
  {
    id: facilityIdTwo,
    facility_code: "FAC-TWO",
    name: "Facility Two",
    facility_type: "clinic",
    address: null,
    city: null,
    region: null,
    country_code: "IN",
    timezone: "Asia/Kolkata",
    is_active: true,
  },
  {
    id: inactiveFacilityId,
    facility_code: "FAC-INACTIVE",
    name: "Inactive Facility",
    facility_type: "warehouse",
    address: null,
    city: null,
    region: null,
    country_code: "IN",
    timezone: "Asia/Kolkata",
    is_active: false,
  },
];

const medicines: Medicine[] = [
  {
    id: medicineIdOne,
    generic_name: "Medicine One",
    brand_name: null,
    strength: "500 mg",
    dosage_form: "tablet",
    unit_of_measure: "tablet",
    atc_code: null,
  },
  {
    id: medicineIdTwo,
    generic_name: "Medicine Two",
    brand_name: null,
    strength: "250 mg",
    dosage_form: "capsule",
    unit_of_measure: "capsule",
    atc_code: null,
  },
];

const user: User = {
  id: userId,
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  aud: "authenticated",
  created_at: "2026-01-01T00:00:00.000Z",
};
const syntheticFixture = createSyntheticSeedData();

const mockGetUser = vi.fn();
const authenticatedClient = {
  auth: { getUser: mockGetUser },
} as unknown as Awaited<ReturnType<typeof createSupabaseServerClient>>;

function makeBatch(
  facilityId: string,
  medicineId: string,
  id: string,
): InventoryBatch {
  return {
    id,
    facility_id: facilityId,
    medicine_id: medicineId,
    batch_number: `LOT-${id.slice(-2)}`,
    manufactured_on: "2026-01-01",
    expires_on: "2027-01-01",
    quantity_on_hand: 8,
    unit_cost: 1,
    received_at: "2026-12-01T09:00:00.000Z",
  };
}

function makeConsumption(
  facilityId: string,
  medicineId: string,
  id: string,
  recordedOn: string,
): ConsumptionRecord {
  return {
    id,
    facility_id: facilityId,
    medicine_id: medicineId,
    recorded_on: recordedOn,
    quantity: 3,
    source: "import",
    source_reference: `fixture:${id}`,
  };
}

function makeVerifiedFixtureReport(): PersistedFixtureVerificationReport {
  return {
    status: "verified",
    readOnly: true,
    expectedCounts: {
      facilities: 8,
      medicines: 20,
      combinations: 160,
      consumptionRecords: 14400,
      inventoryBatches: 163,
    },
    retrievedCounts: {
      facilities: 8,
      medicines: 20,
      combinations: 160,
      consumptionRecords: 14400,
      inventoryBatches: 163,
    },
    readsComplete: true,
    access: {
      expectedFacilities: 8,
      visibleExpectedFacilities: 8,
      inaccessibleOrUnavailableFacilityIds: [],
    },
    dateCoverage: {
      expectedStart: "2026-09-07",
      expectedEnd: "2026-12-05",
      retrievedDistinctDates: 90,
      retrievedDates: [],
      missingExpectedDates: [],
      unexpectedDates: [],
    },
    verification: {
      status: "verified",
      fixtureId: "aushadhisetu-demo-2026-12",
      fixtureVersion: "1.0.0",
      expectedCounts: {
        facilities: 8,
        medicines: 20,
        combinations: 160,
        consumptionRecords: 14400,
        inventoryBatches: 163,
      },
      actualCounts: {
        facilities: 8,
        medicines: 20,
        combinations: 160,
        consumptionRecords: 14400,
        inventoryBatches: 163,
      },
      actualHashes: {
        facilitiesSha256: "verified",
        medicinesSha256: "verified",
        consumptionSha256: "verified",
        inventorySha256: "verified",
      },
      failures: [],
    } satisfies FixtureVerificationResult,
    queryFailures: [],
    verifiedFixture: syntheticFixture,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(createSupabaseServerClient).mockResolvedValue(authenticatedClient);
  mockGetUser.mockResolvedValue({
    data: { user },
    error: null,
  });
  vi.mocked(listFacilities).mockResolvedValue(facilities);
  vi.mocked(listMedicines).mockResolvedValue(medicines);
  vi.mocked(fetchInventoryBatches).mockResolvedValue([]);
  vi.mocked(fetchConsumptionHistory).mockResolvedValue([]);
  vi.mocked(verifyPersistedSyntheticFixture).mockReset();
});

describe("authenticated Supabase forecasting service", () => {
  it("requires a verified authenticated user before querying facility data", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: null,
    });

    await expect(getAuthenticatedStockoutForecasts(asOfDate)).rejects.toThrow(
      ForecastAuthenticationError,
    );
    expect(listFacilities).not.toHaveBeenCalled();
    expect(listMedicines).not.toHaveBeenCalled();
  });

  it("surfaces authentication verification errors", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: { message: "Auth service unavailable", name: "AuthApiError" },
    });

    await expect(getAuthenticatedStockoutForecasts(asOfDate)).rejects.toThrow(
      "Could not verify the authenticated Supabase user",
    );
    expect(listFacilities).not.toHaveBeenCalled();
  });

  it("preserves facility and medicine counts when no facility-medicine pairs exist", async () => {
    vi.mocked(listFacilities).mockResolvedValue(
      facilities.map((facility) => ({ ...facility, is_active: false })),
    );

    const dashboard = await getAuthenticatedStockoutForecastDashboard(asOfDate);

    expect(dashboard.facilities).toEqual([]);
    expect(dashboard.medicines).toHaveLength(2);
    expect(dashboard.results).toEqual([]);
    expect(dashboard.mode).toBe("real_world");
    expect(dashboard.label).toBe("REAL-WORLD FORECASTS");
  });

  it("loads each active facility once and generates an isolated result per medicine", async () => {
    const batchOne = makeBatch(
      facilityIdOne,
      medicineIdOne,
      "00000004-0000-4000-8000-000000000001",
    );
    const batchTwo = makeBatch(
      facilityIdTwo,
      medicineIdTwo,
      "00000004-0000-4000-8000-000000000002",
    );
    vi.mocked(fetchInventoryBatches).mockImplementation(async (options = {}) =>
      options.facilityId === facilityIdOne ? [batchOne] : [batchTwo],
    );
    vi.mocked(fetchConsumptionHistory).mockImplementation(
      async (facilityId) =>
        facilityId === facilityIdOne
          ? [
              makeConsumption(
                facilityIdOne,
                medicineIdOne,
                "00000005-0000-4000-8000-000000000001",
                "2026-12-05",
              ),
            ]
          : [],
    );

    const results = await getAuthenticatedStockoutForecasts(asOfDate);

    expect(results).toHaveLength(4);
    expect(results.map(({ facility, medicine }) => [
      facility.id,
      medicine.id,
    ])).toEqual([
      [facilityIdOne, medicineIdOne],
      [facilityIdOne, medicineIdTwo],
      [facilityIdTwo, medicineIdOne],
      [facilityIdTwo, medicineIdTwo],
    ]);
    expect(
      results.find(
        ({ facility, medicine }) =>
          facility.id === facilityIdOne && medicine.id === medicineIdOne,
      )?.forecast.usableStock,
    ).toBe(8);
    const observedPair = results.find(
      ({ facility, medicine }) =>
        facility.id === facilityIdOne && medicine.id === medicineIdOne,
    );
    expect(observedPair?.inventoryContext).toMatchObject({
      reportedQuantityOnHandTotal: 8,
      batches: [
        {
          batch_number: "LOT-01",
          quantity_on_hand: 8,
          received_at: "2026-12-01T09:00:00.000Z",
        },
      ],
    });
    expect(observedPair?.consumptionContext).toMatchObject({
      windowStartDate: "2026-11-08",
      windowEndDate: asOfDate,
      recordedQuantityTotal: 3,
      records: [{ recorded_on: "2026-12-05", quantity: 3, source: "import" }],
    });
    expect(
      vi.mocked(fetchInventoryBatches).mock.calls.map(([options]) => options),
    ).toEqual([
      { facilityId: facilityIdOne },
      { facilityId: facilityIdTwo },
    ]);
    expect(
      vi.mocked(fetchConsumptionHistory).mock.calls.map(([facilityId, options]) => [
        facilityId,
        options,
      ]),
    ).toEqual([
      [facilityIdOne, { fromDate: "2026-11-08", toDate: asOfDate }],
      [facilityIdTwo, { fromDate: "2026-11-08", toDate: asOfDate }],
    ]);
    expect(fetchInventoryBatches).toHaveBeenNthCalledWith(
      1,
      { facilityId: facilityIdOne },
      authenticatedClient,
    );
    expect(fetchInventoryBatches).toHaveBeenNthCalledWith(
      2,
      { facilityId: facilityIdTwo },
      authenticatedClient,
    );
    expect(fetchInventoryBatches).not.toHaveBeenCalledWith(
      { facilityId: inactiveFacilityId },
      authenticatedClient,
    );
    expect(results.every(({ forecast }) => forecast.status === "stale_inputs"))
      .toBe(true);
    expect(results.every(({ forecast }) => forecast.riskCategory === null)).toBe(
      true,
    );
    expect(results.every(({ mode, label, dataAvailability }) =>
      mode === "real_world" &&
      label === "REAL-WORLD FORECAST" &&
      dataAvailability.historyCompleteness === "unverified" &&
      dataAvailability.inventoryFreshness === "unknown",
    )).toBe(true);
    expect(listFacilities).toHaveBeenCalledWith(authenticatedClient);
    expect(listMedicines).toHaveBeenCalledWith(authenticatedClient);
    expect(fetchConsumptionHistory).toHaveBeenNthCalledWith(
      1,
      facilityIdOne,
      { fromDate: "2026-11-08", toDate: asOfDate },
      authenticatedClient,
    );
    expect(fetchConsumptionHistory).toHaveBeenNthCalledWith(
      2,
      facilityIdTwo,
      { fromDate: "2026-11-08", toDate: asOfDate },
      authenticatedClient,
    );
  });

  it("does not infer complete history from apparently daily records", async () => {
    vi.mocked(fetchConsumptionHistory).mockResolvedValue(
      Array.from({ length: 28 }, (_, dayOffset) =>
        makeConsumption(
          facilityIdOne,
          medicineIdOne,
          `00000005-0000-4000-8000-${(dayOffset + 1).toString(16).padStart(12, "0")}`,
          new Date(
            Date.parse("2026-11-08T00:00:00.000Z") +
              dayOffset * 86_400_000,
          )
            .toISOString()
            .slice(0, 10),
        ),
      ),
    );

    const [result] = await getAuthenticatedStockoutForecasts(asOfDate);

    expect(result.forecast.status).toBe("stale_inputs");
    expect(result.forecast.averageDailyConsumption).toBeNull();
    expect(result.forecast.daysUntilStockout).toBeNull();
    expect(result.forecast.riskCategory).toBeNull();
    expect(result.dataAvailability).toMatchObject({
      historyCompleteness: "unverified",
      inventoryFreshness: "unknown",
      blockers: [
        "history_completeness_unverified",
        "inventory_freshness_unknown",
      ],
    });
    expect(result.dataAvailability.reasons.join(" ")).toContain(
      "no verified physical inventory count timestamp",
    );
  });

  it("propagates database query failures instead of returning partial forecasts", async () => {
    vi.mocked(fetchInventoryBatches).mockRejectedValue(
      new Error("permission denied"),
    );

    await expect(getAuthenticatedStockoutForecasts(asOfDate)).rejects.toThrow(
      "permission denied",
    );
  });

  it("enables historical demo forecasts only after full persisted fixture verification", async () => {
    vi.mocked(verifyPersistedSyntheticFixture).mockResolvedValue(
      makeVerifiedFixtureReport(),
    );

    const dashboard = await getAuthenticatedStockoutForecastDashboard(
      asOfDate,
      "synthetic_demo",
    );

    expect(verifyPersistedSyntheticFixture).toHaveBeenCalledWith(undefined, {
      includeVerifiedFixture: true,
    });
    expect(dashboard).toMatchObject({
      mode: "synthetic_demo",
      label: "SIMULATED DEMO FORECASTS",
      evaluationDate: "2026-12-05",
      fixtureVerification: { status: "verified", readsComplete: true },
    });
    expect(dashboard.facilities).toHaveLength(8);
    expect(dashboard.medicines).toHaveLength(20);
    expect(dashboard.results).toHaveLength(160);
    expect("verifiedFixture" in (dashboard.fixtureVerification ?? {})).toBe(false);
    const sampleResult = dashboard.results[0];
    expect(sampleResult.consumptionContext).toMatchObject({
      windowStartDate: "2026-11-08",
      windowEndDate: "2026-12-05",
    });
    expect(sampleResult.consumptionContext.records).toHaveLength(28);
    expect(sampleResult.consumptionContext.records[0].recorded_on).toBe(
      "2026-11-08",
    );
    expect(sampleResult.consumptionContext.records[27].recorded_on).toBe(
      "2026-12-05",
    );
    expect(
      dashboard.results.every(
        ({ mode, label, dataAvailability }) =>
          mode === "synthetic_demo" &&
          label === "SIMULATED DEMO FORECAST" &&
          dataAvailability.historyCompleteness === "verified_fixture_window" &&
          dataAvailability.inventoryFreshness === "verified_synthetic_snapshot",
      ),
    ).toBe(true);
    expect(
      dashboard.results.some(({ forecast }) => forecast.status === "available"),
    ).toBe(true);
    expect(
      dashboard.results.every(({ forecast }) =>
        forecast.explanation.includes("not a current real-world prediction"),
      ),
    ).toBe(true);
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
    expect(listFacilities).not.toHaveBeenCalled();
  });

  it.each([
    ["unverified", "failed", true],
    ["incomplete", "query_incomplete", false],
  ] as const)(
    "withholds synthetic forecasts for %s fixture verification",
    async (_label, status, readsComplete) => {
      const report = makeVerifiedFixtureReport();
      report.status = status;
      report.readsComplete = readsComplete;
      if (status === "failed") {
        report.verification = {
          ...report.verification!,
          status: "failed",
          failures: [
            {
              code: "hash_mismatch",
              dataset: "consumption",
              message: "Consumption hash mismatch.",
            },
          ],
        };
        delete report.verifiedFixture;
      } else {
        report.verification = null;
        delete report.verifiedFixture;
      }
      vi.mocked(verifyPersistedSyntheticFixture).mockResolvedValue(report);

      const dashboard = await getAuthenticatedStockoutForecastDashboard(
        asOfDate,
        "synthetic_demo",
      );

      expect(dashboard.mode).toBe("synthetic_demo");
      expect(dashboard.results).toEqual([]);
      expect(dashboard.facilities).toEqual([]);
      expect(dashboard.medicines).toEqual([]);
      expect(dashboard.fixtureVerification?.status).toBe(status);
    },
  );

  it("never enables synthetic evidence for the real-world mode", async () => {
    const dashboard = await getAuthenticatedStockoutForecastDashboard(asOfDate);

    expect(verifyPersistedSyntheticFixture).not.toHaveBeenCalled();
    expect(dashboard.mode).toBe("real_world");
    expect(dashboard.label).toBe("REAL-WORLD FORECASTS");
    expect(dashboard.results.every(({ mode, dataAvailability }) =>
      mode === "real_world" &&
      dataAvailability.historyCompleteness === "unverified" &&
      dataAvailability.inventoryFreshness === "unknown",
    )).toBe(true);
    expect(dashboard.results.every(({ label }) => label === "REAL-WORLD FORECAST"))
      .toBe(true);
  });

  it("fixes the synthetic demo evaluation date to the manifest date", async () => {
    await expect(
      getAuthenticatedStockoutForecastDashboard("2026-12-06", "synthetic_demo"),
    ).rejects.toThrow("Synthetic demo forecasts are fixed to 2026-12-05");
    expect(verifyPersistedSyntheticFixture).not.toHaveBeenCalled();
  });

  it("rejects an invalid as-of date before creating a database client", async () => {
    await expect(
      getAuthenticatedStockoutForecasts("2026-02-30"),
    ).rejects.toThrow(/valid ISO calendar date/);
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
  });
});
