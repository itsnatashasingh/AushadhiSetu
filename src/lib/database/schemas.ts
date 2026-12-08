import { z } from "zod";

export const facilityTypeSchema = z.enum([
  "hospital",
  "clinic",
  "warehouse",
  "pharmacy",
  "other",
]);

export const facilitySchema = z.object({
  id: z.uuid(),
  facility_code: z.string().min(1),
  name: z.string().min(1),
  facility_type: facilityTypeSchema,
  address: z.string().nullable(),
  city: z.string().nullable(),
  region: z.string().nullable(),
  country_code: z.string().nullable(),
  timezone: z.string().min(1),
  is_active: z.boolean(),
});

export const medicineSchema = z.object({
  id: z.uuid(),
  generic_name: z.string().min(1),
  brand_name: z.string().nullable(),
  strength: z.string().nullable(),
  dosage_form: z.string().min(1),
  unit_of_measure: z.string().min(1),
  atc_code: z.string().nullable(),
});

export const inventoryBatchSchema = z
  .object({
    id: z.uuid(),
    facility_id: z.uuid(),
    medicine_id: z.uuid(),
    batch_number: z.string().min(1),
    manufactured_on: z.iso.date().nullable(),
    expires_on: z.iso.date(),
    quantity_on_hand: z.number().positive(),
    unit_cost: z.number().nonnegative().nullable(),
    received_at: z.iso.datetime({ offset: true }),
  })
  .refine(
    (batch) =>
      batch.manufactured_on === null ||
      batch.manufactured_on <= batch.expires_on,
    {
      message: "Manufacture date must be on or before the expiry date.",
      path: ["expires_on"],
    },
  );

export const consumptionRecordSchema = z.object({
  id: z.uuid(),
  facility_id: z.uuid(),
  medicine_id: z.uuid(),
  recorded_on: z.iso.date(),
  quantity: z.number().positive(),
  source: z.enum(["manual", "import", "system"]),
  source_reference: z.string().nullable(),
});

export const supplierMedicineSchema = z.object({
  facility_id: z.uuid(),
  supplier_id: z.uuid(),
  medicine_id: z.uuid(),
  lead_time_days: z.number().int().positive(),
  unit_cost: z.number().nonnegative().nullable(),
});

export const supplierSchema = z.object({
  id: z.uuid(),
  facility_id: z.uuid(),
  name: z.string().min(1),
  supplier_code: z.string().nullable(),
  contact_email: z.string().nullable(),
  contact_phone: z.string().nullable(),
  is_active: z.boolean(),
});

export type Facility = z.infer<typeof facilitySchema>;
export type Medicine = z.infer<typeof medicineSchema>;
export type InventoryBatch = z.infer<typeof inventoryBatchSchema>;
export type ConsumptionRecord = z.infer<typeof consumptionRecordSchema>;
export type SupplierMedicine = z.infer<typeof supplierMedicineSchema>;
export type Supplier = z.infer<typeof supplierSchema>;
