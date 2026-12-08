import {
  consumptionRecordSchema,
  facilitySchema,
  inventoryBatchSchema,
  medicineSchema,
  supplierMedicineSchema,
} from "./database/schemas";

export const SYNTHETIC_AS_OF_DATE = "2026-12-05";
export const SYNTHETIC_HISTORY_DAYS = 90;

const facilityDefinitions = [
  {
    code: "SYN-FAC-A",
    name: "Aster Vale General Hospital",
    type: "hospital",
    city: "Aster Vale",
    region: "North District",
  },
  {
    code: "SYN-FAC-B",
    name: "Meadowbridge Urban Clinic",
    type: "clinic",
    city: "Meadowbridge",
    region: "Central District",
  },
  {
    code: "SYN-FAC-C",
    name: "Willow Creek Primary Health Centre",
    type: "clinic",
    city: "Willow Creek",
    region: "East District",
  },
  {
    code: "SYN-FAC-D",
    name: "Redstone District Hospital",
    type: "hospital",
    city: "Redstone",
    region: "South District",
  },
  {
    code: "SYN-FAC-E",
    name: "Pinehaven Community Health Centre",
    type: "clinic",
    city: "Pinehaven",
    region: "West District",
  },
  {
    code: "SYN-FAC-F",
    name: "Silverlake General Hospital",
    type: "hospital",
    city: "Silverlake",
    region: "Lake District",
  },
  {
    code: "SYN-FAC-G",
    name: "Brookfield District Hospital",
    type: "hospital",
    city: "Brookfield",
    region: "River District",
  },
  {
    code: "SYN-FAC-H",
    name: "Juniper Row Urban Clinic",
    type: "clinic",
    city: "Juniper Row",
    region: "Central District",
  },
] as const;

const medicineDefinitions = [
  ["paracetamol", "500 mg", "tablet", "tablet", 2],
  ["amoxicillin", "500 mg", "capsule", "capsule", 2],
  ["azithromycin", "500 mg", "tablet", "tablet", 1],
  ["metformin", "500 mg", "tablet", "tablet", 3],
  ["amlodipine", "5 mg", "tablet", "tablet", 2],
  ["oral rehydration salts", "20.5 g", "sachet", "sachet", 2],
  ["cetirizine", "10 mg", "tablet", "tablet", 1],
  ["ibuprofen", "400 mg", "tablet", "tablet", 2],
  ["omeprazole", "20 mg", "capsule", "capsule", 2],
  ["salbutamol", "100 mcg per actuation", "inhaler", "inhaler", 1],
  ["ciprofloxacin", "500 mg", "tablet", "tablet", 1],
  ["losartan", "50 mg", "tablet", "tablet", 2],
  ["atorvastatin", "10 mg", "tablet", "tablet", 1],
  ["cefixime", "200 mg", "tablet", "tablet", 1],
  ["iron and folic acid", "60 mg and 0.5 mg", "tablet", "tablet", 3],
  ["zinc sulfate", "20 mg", "tablet", "tablet", 2],
  ["doxycycline", "100 mg", "capsule", "capsule", 1],
  ["human insulin, regular", "100 IU/mL", "vial", "vial", 1],
  ["pantoprazole", "40 mg", "tablet", "tablet", 2],
  ["diclofenac", "50 mg", "tablet", "tablet", 1],
] as const;

const supplierDefinitions = [
  {
    facilityIndex: 0,
    code: "SYN-SUP-A",
    name: "Northstar Medical Logistics",
  },
  {
    facilityIndex: 1,
    code: "SYN-SUP-B",
    name: "Meadowline Health Supply",
  },
  {
    facilityIndex: 2,
    code: "SYN-SUP-C",
    name: "Cedar Grove Pharmaceuticals",
  },
  {
    facilityIndex: 3,
    code: "SYN-SUP-D",
    name: "Riverbend Medical Wholesale",
  },
  {
    facilityIndex: 4,
    code: "SYN-SUP-E",
    name: "Brightpath Clinical Supplies",
  },
] as const;

const facilityNamespace = "00000001";
const medicineNamespace = "00000002";
const supplierNamespace = "00000003";
const batchNamespace = "00000004";
const consumptionNamespace = "00000005";

function stableUuid(namespace: string, index: number): string {
  return `${namespace}-0000-4000-8000-${index.toString(16).padStart(12, "0")}`;
}

function shiftDate(date: string, days: number): string {
  const shifted = new Date(`${date}T00:00:00.000Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

const facilities = facilityDefinitions.map((definition, index) => {
  const facility = {
    id: stableUuid(facilityNamespace, index + 1),
    facility_code: definition.code,
    name: definition.name,
    facility_type: definition.type,
    address: `Synthetic ${definition.name} campus`,
    city: definition.city,
    region: definition.region,
    country_code: "IN",
    timezone: "Asia/Kolkata",
    is_active: true,
  };
  return facilitySchema.parse(facility);
});

const medicines = medicineDefinitions.map(
  ([genericName, strength, dosageForm, unitOfMeasure], index) => {
    const medicine = {
      id: stableUuid(medicineNamespace, index + 1),
      generic_name: genericName,
      brand_name: null,
      strength,
      dosage_form: dosageForm,
      unit_of_measure: unitOfMeasure,
      atc_code: null,
    };
    return medicineSchema.parse(medicine);
  },
);

const facilitiesByIndex = facilities;
type SyntheticSupplier = {
  id: string;
  facility_id: string;
  name: string;
  supplier_code: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  is_active: boolean;
};

const suppliers = supplierDefinitions.map<SyntheticSupplier>((definition, index) => ({
  id: stableUuid(supplierNamespace, index + 1),
  facility_id: facilitiesByIndex[definition.facilityIndex].id,
  name: definition.name,
  supplier_code: definition.code,
  contact_email: null,
  contact_phone: null,
  is_active: true,
}));

const supplierMedicines = supplierDefinitions.flatMap((definition, index) => {
  const supplier = suppliers[index];
  const medicineIndexes = [0, 1, 3, 5, 9];

  return medicineIndexes.map((medicineIndex) => {
    const link = {
      facility_id: supplier.facility_id,
      supplier_id: supplier.id,
      medicine_id: medicines[medicineIndex].id,
      lead_time_days:
        definition.facilityIndex === 0 && medicineIndex === 0
          ? 28
          : 5 + ((index * 7 + medicineIndex * 3) % 18),
      unit_cost: Number((0.2 + ((medicineIndex * 13 + index * 7) % 70) / 10).toFixed(2)),
    };
    return supplierMedicineSchema.parse(link);
  });
});

function quantityOnHand(facilityIndex: number, medicineIndex: number): number {
  if (medicineIndex === 0 && facilityIndex === 0) return 5;
  if (medicineIndex === 0 && facilityIndex === 1) return 100;
  if (medicineIndex === 0 && facilityIndex === 2) return 20;
  if (medicineIndex === 1 && facilityIndex === 0) return 14;
  if (medicineIndex === 3 && facilityIndex === 0) return 240;
  if (medicineIndex === 7 && facilityIndex === 3) return 320;
  if (medicineIndex === 13 && facilityIndex === 4) return 34;
  return 60 + ((facilityIndex * 41 + medicineIndex * 23) % 181);
}

function makeBatches() {
  const batches = [];
  let batchIndex = 0;

  for (let facilityIndex = 0; facilityIndex < facilities.length; facilityIndex += 1) {
    for (let medicineIndex = 0; medicineIndex < medicines.length; medicineIndex += 1) {
      const totalQuantity = quantityOnHand(facilityIndex, medicineIndex);
      const isNearExpiry =
        (facilityIndex === 3 && medicineIndex === 1) ||
        (facilityIndex === 4 && medicineIndex === 13) ||
        (facilityIndex === 6 && medicineIndex === 5);
      const splitQuantity = isNearExpiry
        ? Math.max(1, Math.floor(totalQuantity * 0.2))
        : 0;
      const allocations = isNearExpiry
        ? [splitQuantity, totalQuantity - splitQuantity]
        : [totalQuantity];

      for (let lotIndex = 0; lotIndex < allocations.length; lotIndex += 1) {
        batchIndex += 1;
        const nearExpiryDate =
          facilityIndex === 3 && medicineIndex === 1
            ? "2027-01-10"
            : facilityIndex === 4 && medicineIndex === 13
              ? "2027-01-18"
              : "2027-02-02";
        const expiresOn =
          isNearExpiry && lotIndex === 0
            ? nearExpiryDate
            : shiftDate(SYNTHETIC_AS_OF_DATE, 365 + ((facilityIndex + medicineIndex) % 240));
        const batch = {
          id: stableUuid(batchNamespace, batchIndex),
          facility_id: facilities[facilityIndex].id,
          medicine_id: medicines[medicineIndex].id,
          batch_number: `SYN-${facilities[facilityIndex].facility_code}-${medicineIndex + 1}-${lotIndex + 1}`,
          manufactured_on: shiftDate(expiresOn, -365),
          expires_on: expiresOn,
          quantity_on_hand: allocations[lotIndex],
          unit_cost: Number((0.15 + ((medicineIndex * 17 + facilityIndex * 11) % 90) / 10).toFixed(2)),
          received_at: `${shiftDate(SYNTHETIC_AS_OF_DATE, -20 - lotIndex)}T09:00:00.000Z`,
        };
        batches.push(inventoryBatchSchema.parse(batch));
      }
    }
  }

  return batches;
}

function facilityDemandFactor(facilityIndex: number): number {
  if (facilityIndex === 0 || facilityIndex === 3 || facilityIndex === 5 || facilityIndex === 6) {
    return 1.5;
  }
  if (facilityIndex === 1 || facilityIndex === 7) return 0.55;
  if (facilityIndex === 2) return 0.75;
  return 1;
}

function dailyConsumption(
  facilityIndex: number,
  medicineIndex: number,
  dayIndex: number,
): number {
  const baseDemand = medicineDefinitions[medicineIndex][4];
  const trend = 1 + (dayIndex / (SYNTHETIC_HISTORY_DAYS - 1)) * 0.12;
  const spike = (dayIndex + facilityIndex * 3 + medicineIndex * 5) % 23 === 0 ? 1.8 : 1;
  return Math.max(
    1,
    Math.round(baseDemand * facilityDemandFactor(facilityIndex) * trend * spike),
  );
}

function makeConsumptionHistory() {
  const records = [];
  let recordIndex = 0;

  for (let facilityIndex = 0; facilityIndex < facilities.length; facilityIndex += 1) {
    for (let medicineIndex = 0; medicineIndex < medicines.length; medicineIndex += 1) {
      for (let dayIndex = 0; dayIndex < SYNTHETIC_HISTORY_DAYS; dayIndex += 1) {
        recordIndex += 1;
        const record = {
          id: stableUuid(consumptionNamespace, recordIndex),
          facility_id: facilities[facilityIndex].id,
          medicine_id: medicines[medicineIndex].id,
          recorded_on: shiftDate(
            SYNTHETIC_AS_OF_DATE,
            dayIndex - (SYNTHETIC_HISTORY_DAYS - 1),
          ),
          quantity: dailyConsumption(facilityIndex, medicineIndex, dayIndex),
          source: "import" as const,
          source_reference: `synthetic:${facilities[facilityIndex].facility_code}:${medicineIndex + 1}:${dayIndex}`,
        };
        records.push(consumptionRecordSchema.parse(record));
      }
    }
  }

  return records;
}

export type SyntheticSeedData = ReturnType<typeof createSyntheticSeedData>;

export function createSyntheticSeedData() {
  return {
    facilities,
    medicines,
    suppliers,
    supplierMedicines,
    inventoryBatches: makeBatches(),
    consumptionRecords: makeConsumptionHistory(),
  };
}
