import type { SyntheticSeedData } from "./synthetic-data";
import {
  SYNTHETIC_AS_OF_DATE,
  SYNTHETIC_HISTORY_DAYS,
} from "./synthetic-data";

function assertUnique(values: string[], label: string) {
  if (new Set(values).size !== values.length) {
    throw new Error(`Synthetic seed contains duplicate ${label}.`);
  }
}

export function validateSyntheticSeedData(data: SyntheticSeedData): void {
  if (data.facilities.length !== 8) {
    throw new Error("Synthetic seed must contain exactly 8 facilities.");
  }
  if (data.medicines.length !== 20) {
    throw new Error("Synthetic seed must contain exactly 20 medicines.");
  }
  if (data.suppliers.length !== 5) {
    throw new Error("Synthetic seed must contain exactly 5 suppliers.");
  }
  if (data.inventoryBatches.length < 100) {
    throw new Error("Synthetic seed must contain at least 100 inventory batches.");
  }
  if (data.consumptionRecords.length !== 8 * 20 * SYNTHETIC_HISTORY_DAYS) {
    throw new Error("Synthetic seed must contain 90 daily records per facility and medicine.");
  }

  assertUnique(data.facilities.map((row) => row.id), "facility IDs");
  assertUnique(data.facilities.map((row) => row.facility_code), "facility codes");
  assertUnique(data.medicines.map((row) => row.id), "medicine IDs");
  assertUnique(data.suppliers.map((row) => row.id), "supplier IDs");
  assertUnique(
    data.suppliers.map((row) => `${row.facility_id}:${row.supplier_code}`),
    "facility and supplier codes",
  );
  assertUnique(data.inventoryBatches.map((row) => row.id), "batch IDs");
  assertUnique(data.consumptionRecords.map((row) => row.id), "consumption IDs");
  assertUnique(
    data.inventoryBatches.map(
      (row) => `${row.facility_id}:${row.medicine_id}:${row.batch_number}`,
    ),
    "facility, medicine, and batch combinations",
  );
  assertUnique(
    data.consumptionRecords.map((row) => row.source_reference ?? ""),
    "consumption source references",
  );
  assertUnique(
    data.supplierMedicines.map(
      (row) => `${row.facility_id}:${row.supplier_id}:${row.medicine_id}`,
    ),
    "supplier medicine relationships",
  );

  const facilityIds = new Set(data.facilities.map((row) => row.id));
  const medicineIds = new Set(data.medicines.map((row) => row.id));
  const supplierById = new Map(data.suppliers.map((row) => [row.id, row]));

  for (const batch of data.inventoryBatches) {
    if (!facilityIds.has(batch.facility_id) || !medicineIds.has(batch.medicine_id)) {
      throw new Error(`Inventory batch ${batch.id} references an unknown facility or medicine.`);
    }
    if (
      batch.quantity_on_hand <= 0 ||
      !batch.manufactured_on ||
      batch.expires_on <= batch.manufactured_on
    ) {
      throw new Error(`Inventory batch ${batch.id} has invalid quantity or dates.`);
    }
  }

  for (const record of data.consumptionRecords) {
    if (!facilityIds.has(record.facility_id) || !medicineIds.has(record.medicine_id)) {
      throw new Error(`Consumption record ${record.id} references an unknown facility or medicine.`);
    }
    if (record.quantity <= 0 || !record.source_reference) {
      throw new Error(`Consumption record ${record.id} has invalid quantity or source reference.`);
    }
  }

  for (const supplier of data.suppliers) {
    if (!facilityIds.has(supplier.facility_id)) {
      throw new Error(`Supplier ${supplier.id} references an unknown facility.`);
    }
  }

  for (const link of data.supplierMedicines) {
    if (
      !facilityIds.has(link.facility_id) ||
      !supplierById.has(link.supplier_id) ||
      !medicineIds.has(link.medicine_id)
    ) {
      throw new Error("Supplier medicine link references an unknown record.");
    }
    if (supplierById.get(link.supplier_id)?.facility_id !== link.facility_id) {
      throw new Error("Supplier medicine link has a mismatched facility relationship.");
    }
    if (link.lead_time_days <= 0) {
      throw new Error("Supplier lead times must be positive.");
    }
  }

  const paracetamol = data.medicines.find(
    (medicine) => medicine.generic_name === "paracetamol",
  );
  const demoFacilityIds = new Map(
    data.facilities.map((facility) => [facility.facility_code, facility.id]),
  );
  if (!paracetamol) {
    throw new Error("Synthetic seed is missing paracetamol 500 mg.");
  }

  const demoQuantities = ["SYN-FAC-A", "SYN-FAC-B", "SYN-FAC-C"].map((code) => {
    const facilityId = demoFacilityIds.get(code);
    return data.inventoryBatches
      .filter(
        (batch) =>
          batch.facility_id === facilityId && batch.medicine_id === paracetamol.id,
      )
      .reduce((sum, batch) => sum + batch.quantity_on_hand, 0);
  });

  if (demoQuantities[0] !== 5 || demoQuantities[1] !== 100 || demoQuantities[2] !== 20) {
    throw new Error("Paracetamol demonstration stock must be 5, 100, and 20 units.");
  }

  const facilityA = demoFacilityIds.get("SYN-FAC-A");
  const paracetamolConsumption = data.consumptionRecords
    .filter(
      (record) =>
        record.facility_id === facilityA && record.medicine_id === paracetamol.id,
    )
    .reduce((sum, record) => sum + record.quantity, 0);
  if (paracetamolConsumption / SYNTHETIC_HISTORY_DAYS < 2) {
    throw new Error("Facility A paracetamol consumption is too low for the shortage scenario.");
  }

  const facilityB = demoFacilityIds.get("SYN-FAC-B");
  const facilityBRecentDemand = data.consumptionRecords
    .filter(
      (record) =>
        record.facility_id === facilityB &&
        record.medicine_id === paracetamol.id &&
        record.recorded_on >= "2026-11-06",
    )
    .reduce((sum, record) => sum + record.quantity, 0);
  if (demoQuantities[1] - 20 < facilityBRecentDemand) {
    throw new Error("Facility B does not have enough paracetamol surplus for a possible transfer.");
  }

  const metformin = data.medicines.find(
    (medicine) => medicine.generic_name === "metformin",
  );
  const facilityAMetforminStock = data.inventoryBatches
    .filter(
      (batch) =>
        batch.facility_id === facilityA && batch.medicine_id === metformin?.id,
    )
    .reduce((sum, batch) => sum + batch.quantity_on_hand, 0);
  const facilityAMetforminDailyDemand = data.consumptionRecords
    .filter(
      (record) =>
        record.facility_id === facilityA && record.medicine_id === metformin?.id,
    )
    .reduce((sum, record) => sum + record.quantity, 0) / SYNTHETIC_HISTORY_DAYS;
  if (facilityAMetforminStock <= 0 || facilityAMetforminDailyDemand < 4) {
    throw new Error("Synthetic seed must include well-stocked medicine with high historical demand.");
  }

  const longLeadSupplier = data.supplierMedicines.find(
    (link) =>
      link.facility_id === facilityA &&
      link.medicine_id === paracetamol.id &&
      link.lead_time_days >= 14,
  );
  if (!longLeadSupplier) {
    throw new Error("Synthetic seed must include a long-lead supplier for Facility A paracetamol.");
  }
  if (
    paracetamolConsumption / SYNTHETIC_HISTORY_DAYS *
      longLeadSupplier.lead_time_days <=
    demoQuantities[0]
  ) {
    throw new Error("Facility A paracetamol stock must be below its long-lead demand.");
  }

  if (
    !data.inventoryBatches.some(
      (batch) =>
        batch.expires_on <= "2027-02-28" &&
        batch.expires_on >= SYNTHETIC_AS_OF_DATE,
    )
  ) {
    throw new Error("Synthetic seed must include usable batches approaching expiry.");
  }
}
