type Table<Row, Insert, Update = Partial<Row>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

type FacilityRow = {
  id: string;
  facility_code: string;
  name: string;
  facility_type: "hospital" | "clinic" | "warehouse" | "pharmacy" | "other";
  address: string | null;
  city: string | null;
  region: string | null;
  country_code: string | null;
  timezone: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type MedicineRow = {
  id: string;
  generic_name: string;
  brand_name: string | null;
  strength: string | null;
  dosage_form: string;
  unit_of_measure: string;
  atc_code: string | null;
  created_at: string;
};

type InventoryBatchRow = {
  id: string;
  facility_id: string;
  medicine_id: string;
  batch_number: string;
  manufactured_on: string | null;
  expires_on: string;
  quantity_on_hand: number;
  unit_cost: number | null;
  received_at: string;
  created_at: string;
  updated_at: string;
};

type ConsumptionRecordRow = {
  id: string;
  facility_id: string;
  medicine_id: string;
  recorded_on: string;
  quantity: number;
  source: "manual" | "import" | "system";
  source_reference: string | null;
  recorded_by: string | null;
  created_at: string;
};

type SupplierRow = {
  id: string;
  facility_id: string;
  name: string;
  supplier_code: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type SupplierMedicineRow = {
  facility_id: string;
  supplier_id: string;
  medicine_id: string;
  lead_time_days: number;
  unit_cost: number | null;
  created_at: string;
};

type TransferProposalRow = {
  id: string;
  from_facility_id: string;
  to_facility_id: string;
  medicine_id: string;
  quantity: number;
  status:
    | "proposed"
    | "accepted"
    | "rejected"
    | "in_transit"
    | "completed"
    | "cancelled";
  requested_by: string | null;
  created_at: string;
  updated_at: string;
};

type TransferEventRow = {
  id: string;
  transfer_proposal_id: string;
  event_type:
    | "proposal_created"
    | "proposal_accepted"
    | "proposal_rejected"
    | "shipment_dispatched"
    | "shipment_received"
    | "proposal_cancelled";
  details: Record<string, unknown>;
  changed_by: string | null;
  created_at: string;
};

type FacilityMemberRow = {
  facility_id: string;
  user_id: string;
  role: "owner" | "admin" | "planner" | "viewer";
  is_active: boolean;
  created_at: string;
};

type ProcurementOrderRow = {
  id: string;
  facility_id: string;
  supplier_id: string;
  medicine_id: string;
  order_number: string;
  quantity: number;
  status:
    | "draft"
    | "submitted"
    | "confirmed"
    | "partially_received"
    | "received"
    | "cancelled";
  ordered_on: string;
  expected_delivery_on: string | null;
  requested_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Database = {
  public: {
    Tables: {
      facilities: Table<
        FacilityRow,
        Omit<FacilityRow, "created_at" | "updated_at"> &
          Partial<Pick<FacilityRow, "created_at" | "updated_at">>
      >;
      facility_members: Table<
        FacilityMemberRow,
        Omit<FacilityMemberRow, "created_at"> &
          Partial<Pick<FacilityMemberRow, "created_at">>
      >;
      medicines: Table<
        MedicineRow,
        Omit<MedicineRow, "created_at"> &
          Partial<Pick<MedicineRow, "created_at">>
      >;
      inventory_batches: Table<
        InventoryBatchRow,
        Omit<InventoryBatchRow, "id" | "created_at" | "updated_at"> &
          Partial<
            Pick<InventoryBatchRow, "id" | "created_at" | "updated_at">
          >
      >;
      consumption_records: Table<
        ConsumptionRecordRow,
        Omit<ConsumptionRecordRow, "created_at" | "recorded_by"> &
          Partial<Pick<ConsumptionRecordRow, "created_at" | "recorded_by">>
      >;
      suppliers: Table<
        SupplierRow,
        Omit<SupplierRow, "created_at" | "updated_at"> &
          Partial<Pick<SupplierRow, "created_at" | "updated_at">>
      >;
      supplier_medicines: Table<
        SupplierMedicineRow,
        Omit<SupplierMedicineRow, "created_at"> &
          Partial<Pick<SupplierMedicineRow, "created_at">>
      >;
      transfer_proposals: Table<
        TransferProposalRow,
        Omit<TransferProposalRow, "id" | "created_at" | "updated_at"> &
          Partial<
            Pick<TransferProposalRow, "id" | "created_at" | "updated_at">
          >
      >;
      transfer_events: Table<
        TransferEventRow,
        Omit<TransferEventRow, "id" | "created_at" | "details"> &
          Partial<Pick<TransferEventRow, "id" | "created_at" | "details">>
      >;
      procurement_orders: Table<
        ProcurementOrderRow,
        Omit<ProcurementOrderRow, "created_at" | "updated_at"> &
          Partial<Pick<ProcurementOrderRow, "created_at" | "updated_at">>
      >;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
