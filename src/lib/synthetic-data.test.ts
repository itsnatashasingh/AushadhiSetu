import { describe, expect, it } from "vitest";
import { createSyntheticSeedData, SYNTHETIC_HISTORY_DAYS } from "./synthetic-data";
import { validateSyntheticSeedData } from "./validate-synthetic-data";

describe("synthetic seed data", () => {
  it("is deterministic and contains the requested dataset sizes", () => {
    const first = createSyntheticSeedData();
    const second = createSyntheticSeedData();

    expect(first.facilities).toHaveLength(8);
    expect(first.medicines).toHaveLength(20);
    expect(first.suppliers).toHaveLength(5);
    expect(first.inventoryBatches.length).toBeGreaterThanOrEqual(100);
    expect(first.consumptionRecords).toHaveLength(
      8 * 20 * SYNTHETIC_HISTORY_DAYS,
    );
    expect(first.inventoryBatches.map((row) => row.id)).toEqual(
      second.inventoryBatches.map((row) => row.id),
    );
    expect(first.consumptionRecords).toEqual(second.consumptionRecords);
  });

  it("keeps all foreign keys, quantities, dates, and shortage scenario consistent", () => {
    const data = createSyntheticSeedData();

    expect(() => validateSyntheticSeedData(data)).not.toThrow();

    const paracetamol = data.medicines.find(
      (medicine) => medicine.generic_name === "paracetamol",
    );
    const facilityA = data.facilities.find(
      (facility) => facility.facility_code === "SYN-FAC-A",
    );
    const facilityB = data.facilities.find(
      (facility) => facility.facility_code === "SYN-FAC-B",
    );
    const quantityAt = (facilityId: string | undefined) =>
      data.inventoryBatches
        .filter(
          (batch) =>
            batch.facility_id === facilityId &&
            batch.medicine_id === paracetamol?.id,
        )
        .reduce((sum, batch) => sum + batch.quantity_on_hand, 0);

    expect(quantityAt(facilityA?.id)).toBe(5);
    expect(quantityAt(facilityB?.id)).toBe(100);
    expect(
      data.consumptionRecords
        .filter(
          (record) =>
            record.facility_id === facilityA?.id &&
            record.medicine_id === paracetamol?.id,
        )
        .every((record) => record.quantity >= 0),
    ).toBe(true);
  });

  it("includes the requested medicine catalogue and repeatable daily history", () => {
    const data = createSyntheticSeedData();
    const requiredMedicines = [
      "paracetamol",
      "amoxicillin",
      "azithromycin",
      "metformin",
      "amlodipine",
      "oral rehydration salts",
      "cetirizine",
      "ibuprofen",
      "omeprazole",
      "salbutamol",
    ];

    expect(data.medicines.map((medicine) => medicine.generic_name)).toEqual(
      expect.arrayContaining(requiredMedicines),
    );
    for (const facility of data.facilities) {
      for (const medicine of data.medicines) {
        const history = data.consumptionRecords.filter(
          (record) =>
            record.facility_id === facility.id &&
            record.medicine_id === medicine.id,
        );
        expect(history).toHaveLength(SYNTHETIC_HISTORY_DAYS);
        expect(new Set(history.map((record) => record.recorded_on))).toHaveLength(
          SYNTHETIC_HISTORY_DAYS,
        );
      }
    }
  });
});
