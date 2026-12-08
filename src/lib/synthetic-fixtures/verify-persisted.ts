import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  fetchConsumptionHistory,
  fetchInventoryBatches,
  listFacilities,
  listMedicines,
} from "../database/queries";
import type { Database } from "../database/types";
import { createSupabaseServerClient } from "../supabase/server";
import { createSyntheticSeedData } from "../synthetic-data";
import { validateSyntheticSeedData } from "../validate-synthetic-data";
import { SYNTHETIC_FIXTURE_V1 } from "./manifest-v1";
import {
  verifySyntheticFixture,
  type FixtureVerificationResult,
  type PersistedSyntheticFixture,
} from "./verify";

type VerificationClient = SupabaseClient<Database>;

export type PersistedFixtureVerificationStatus =
  | "verified"
  | "failed"
  | "access_incomplete"
  | "query_incomplete"
  | "unauthenticated"
  | "authentication_error";

export interface PersistedFixtureQueryFailure {
  operation: string;
  facilityId?: string;
  code?: string;
  message: string;
}

export interface PersistedFixtureVerificationReport {
  status: PersistedFixtureVerificationStatus;
  readOnly: true;
  expectedCounts: {
    facilities: number;
    medicines: number;
    combinations: number;
    consumptionRecords: number;
    inventoryBatches: number;
  };
  retrievedCounts: {
    facilities: number | null;
    medicines: number | null;
    combinations: number | null;
    consumptionRecords: number | null;
    inventoryBatches: number | null;
  };
  readsComplete: boolean;
  access: {
    expectedFacilities: number;
    visibleExpectedFacilities: number | null;
    inaccessibleOrUnavailableFacilityIds: readonly string[] | null;
  };
  dateCoverage: {
    expectedStart: string;
    expectedEnd: string;
    retrievedDistinctDates: number | null;
    retrievedDates: readonly string[] | null;
    missingExpectedDates: readonly string[] | null;
    unexpectedDates: readonly string[] | null;
  };
  verification: FixtureVerificationResult | null;
  queryFailures: readonly PersistedFixtureQueryFailure[];
  verifiedFixture?: PersistedSyntheticFixture;
}

type QueryableError = {
  code?: unknown;
  message?: unknown;
};

function errorDetails(error: unknown): Pick<PersistedFixtureQueryFailure, "code" | "message"> {
  if (error instanceof Error) {
    const queryError = error as Error & QueryableError;
    return {
      ...(typeof queryError.code === "string" ? { code: queryError.code } : {}),
      message: queryError.message,
    };
  }
  return { message: "The query failed with a non-Error value." };
}

function emptyCounts(): PersistedFixtureVerificationReport["retrievedCounts"] {
  return {
    facilities: null,
    medicines: null,
    combinations: null,
    consumptionRecords: null,
    inventoryBatches: null,
  };
}

function expectedCounts(): PersistedFixtureVerificationReport["expectedCounts"] {
  const { expected } = SYNTHETIC_FIXTURE_V1;
  return {
    facilities: expected.facilityCount,
    medicines: expected.medicineCount,
    combinations: expected.facilityMedicineCombinations,
    consumptionRecords: expected.consumptionRecords,
    inventoryBatches: expected.inventoryBatches,
  };
}

function baseReport(
  status: PersistedFixtureVerificationStatus,
): PersistedFixtureVerificationReport {
  return {
    status,
    readOnly: true,
    expectedCounts: expectedCounts(),
    retrievedCounts: emptyCounts(),
    readsComplete: false,
    access: {
      expectedFacilities: SYNTHETIC_FIXTURE_V1.expected.facilityCount,
      visibleExpectedFacilities: null,
      inaccessibleOrUnavailableFacilityIds: null,
    },
    dateCoverage: {
      expectedStart: SYNTHETIC_FIXTURE_V1.consumptionCoverage.startDate,
      expectedEnd: SYNTHETIC_FIXTURE_V1.consumptionCoverage.endDate,
      retrievedDistinctDates: null,
      retrievedDates: null,
      missingExpectedDates: null,
      unexpectedDates: null,
    },
    verification: null,
    queryFailures: [],
  };
}

function makeQueryFailure(
  operation: string,
  error: unknown,
  facilityId?: string,
): PersistedFixtureQueryFailure {
  return {
    operation,
    ...(facilityId ? { facilityId } : {}),
    ...errorDetails(error),
  };
}

function getDateCoverage(dates: readonly string[]) {
  const expectedDates = new Set<string>();
  const start = new Date(`${SYNTHETIC_FIXTURE_V1.consumptionCoverage.startDate}T00:00:00.000Z`);
  for (let offset = 0; offset < 90; offset += 1) {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + offset);
    expectedDates.add(date.toISOString().slice(0, 10));
  }

  const retrievedDates = [...new Set(dates)].sort();
  const retrievedDateSet = new Set(retrievedDates);
  return {
    expectedStart: SYNTHETIC_FIXTURE_V1.consumptionCoverage.startDate,
    expectedEnd: SYNTHETIC_FIXTURE_V1.consumptionCoverage.endDate,
    retrievedDistinctDates: retrievedDates.length,
    retrievedDates,
    missingExpectedDates: [...expectedDates].filter((date) => !retrievedDateSet.has(date)),
    unexpectedDates: retrievedDates.filter((date) => !expectedDates.has(date)),
  };
}

async function loadFacilityAndMedicineCatalog(client: VerificationClient) {
  const [facilitiesResult, medicinesResult] = await Promise.allSettled([
    listFacilities(client),
    listMedicines(client),
  ]);
  const queryFailures: PersistedFixtureQueryFailure[] = [];

  if (facilitiesResult.status === "rejected") {
    queryFailures.push(makeQueryFailure("listing facilities under RLS", facilitiesResult.reason));
  }
  if (medicinesResult.status === "rejected") {
    queryFailures.push(makeQueryFailure("listing medicines", medicinesResult.reason));
  }

  return {
    facilities:
      facilitiesResult.status === "fulfilled" ? facilitiesResult.value : null,
    medicines:
      medicinesResult.status === "fulfilled" ? medicinesResult.value : null,
    queryFailures,
  };
}

type FacilityRead = {
  facilityId: string;
  dataset: "inventory" | "consumption";
  read: () => Promise<
    | Awaited<ReturnType<typeof fetchInventoryBatches>>
    | Awaited<ReturnType<typeof fetchConsumptionHistory>>
  >;
};

export async function verifyPersistedSyntheticFixture(
  client?: VerificationClient,
  options: { includeVerifiedFixture?: boolean } = {},
): Promise<PersistedFixtureVerificationReport> {
  const report = baseReport("query_incomplete");
  const expected = createSyntheticSeedData();
  validateSyntheticSeedData(expected);

  const supabase = client ?? (await createSupabaseServerClient());
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) {
    return {
      ...report,
      status: "authentication_error",
      queryFailures: [makeQueryFailure("verifying the authenticated user", authError)],
    };
  }
  if (!authData.user) {
    return { ...report, status: "unauthenticated" };
  }

  const catalog = await loadFacilityAndMedicineCatalog(supabase);
  const expectedFacilityIds = new Set(
    SYNTHETIC_FIXTURE_V1.identities.facilities.map(({ id }) => id),
  );
  const expectedMedicineIds = new Set(
    SYNTHETIC_FIXTURE_V1.identities.medicines.map(({ id }) => id),
  );
  const visibleFacilities =
    catalog.facilities?.filter((facility) => expectedFacilityIds.has(facility.id)) ?? [];
  const visibleMedicines =
    catalog.medicines?.filter((medicine) => expectedMedicineIds.has(medicine.id)) ?? [];
  const inaccessibleFacilityIds =
    catalog.facilities === null
      ? null
      : SYNTHETIC_FIXTURE_V1.identities.facilities
          .filter(
            ({ id }) =>
              !catalog.facilities?.some((facility) => facility.id === id),
          )
          .map(({ id }) => id);

  if (catalog.queryFailures.length > 0) {
    return {
      ...report,
      status: "query_incomplete",
      retrievedCounts: {
        ...report.retrievedCounts,
        facilities: catalog.facilities === null ? null : visibleFacilities.length,
        medicines: catalog.medicines === null ? null : visibleMedicines.length,
      },
      access: {
        ...report.access,
        visibleExpectedFacilities:
          catalog.facilities === null ? null : visibleFacilities.length,
        inaccessibleOrUnavailableFacilityIds: inaccessibleFacilityIds,
      },
      queryFailures: catalog.queryFailures,
    };
  }

  if (
    catalog.facilities === null ||
    visibleFacilities.length !== SYNTHETIC_FIXTURE_V1.expected.facilityCount
  ) {
    return {
      ...report,
      status: "access_incomplete",
      retrievedCounts: {
        ...report.retrievedCounts,
        facilities: visibleFacilities.length,
        medicines: visibleMedicines.length,
      },
      access: {
        ...report.access,
        visibleExpectedFacilities: visibleFacilities.length,
        inaccessibleOrUnavailableFacilityIds: inaccessibleFacilityIds,
      },
    };
  }

  const facilityReads: FacilityRead[] = visibleFacilities.flatMap((facility) => [
    {
      facilityId: facility.id,
      dataset: "inventory" as const,
      read: () => fetchInventoryBatches({ facilityId: facility.id }, supabase),
    },
    {
      facilityId: facility.id,
      dataset: "consumption" as const,
      read: () => fetchConsumptionHistory(facility.id, {}, supabase),
    },
  ]);
  const settledReads = await Promise.allSettled(
    facilityReads.map(({ read }) => read()),
  );
  const inventoryBatches: Awaited<ReturnType<typeof fetchInventoryBatches>> = [];
  const consumptionRecords: Awaited<ReturnType<typeof fetchConsumptionHistory>> = [];
  const queryFailures = [...catalog.queryFailures];

  settledReads.forEach((result, index) => {
    const operation = facilityReads[index];
    if (result.status === "rejected") {
      queryFailures.push(
        makeQueryFailure(
          operation.dataset === "inventory"
            ? "fetching inventory batches for fixture verification"
            : "fetching consumption history for fixture verification",
          result.reason,
          operation.facilityId,
        ),
      );
    } else if (operation.dataset === "inventory") {
      inventoryBatches.push(
        ...(result.value as Awaited<ReturnType<typeof fetchInventoryBatches>>),
      );
    } else {
      consumptionRecords.push(
        ...(result.value as Awaited<ReturnType<typeof fetchConsumptionHistory>>),
      );
    }
  });

  const retrievedDates = [...new Set(consumptionRecords.map(({ recorded_on }) => recorded_on))].sort();
  const retrievedCombinations = new Set(
    consumptionRecords.map(({ facility_id, medicine_id }) => `${facility_id}:${medicine_id}`),
  ).size;
  const retrievedCounts: PersistedFixtureVerificationReport["retrievedCounts"] = {
    facilities: visibleFacilities.length,
    medicines: visibleMedicines.length,
    combinations: retrievedCombinations,
    consumptionRecords: consumptionRecords.length,
    inventoryBatches: inventoryBatches.length,
  };

  if (queryFailures.length > 0 || catalog.medicines === null) {
    return {
      ...report,
      status: "query_incomplete",
      retrievedCounts: {
        ...retrievedCounts,
        medicines: catalog.medicines === null ? null : visibleMedicines.length,
      },
      readsComplete: false,
      access: {
        ...report.access,
        visibleExpectedFacilities: visibleFacilities.length,
        inaccessibleOrUnavailableFacilityIds: [],
      },
      dateCoverage: getDateCoverage(retrievedDates),
      queryFailures:
        catalog.medicines === null
          ? [...queryFailures, makeQueryFailure("listing medicines", "No result was returned.")]
          : queryFailures,
    };
  }

  const verification = verifySyntheticFixture(SYNTHETIC_FIXTURE_V1, expected, {
    facilities: visibleFacilities,
    medicines: visibleMedicines,
    inventoryBatches,
    consumptionRecords,
  });

  const finalReport: PersistedFixtureVerificationReport = {
    ...report,
    status: verification.status,
    retrievedCounts,
    readsComplete: true,
    access: {
      ...report.access,
      visibleExpectedFacilities: visibleFacilities.length,
      inaccessibleOrUnavailableFacilityIds: [],
    },
    dateCoverage: getDateCoverage(retrievedDates),
    verification,
    queryFailures: [],
  };
  if (verification.status === "verified" && options.includeVerifiedFixture) {
    finalReport.verifiedFixture = {
      facilities: visibleFacilities,
      medicines: visibleMedicines,
      inventoryBatches,
      consumptionRecords,
    };
  }
  return finalReport;
}
