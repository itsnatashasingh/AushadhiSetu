create table public.supplier_medicines (
  facility_id uuid not null,
  supplier_id uuid not null,
  medicine_id uuid not null references public.medicines (id) on delete restrict,
  lead_time_days integer not null check (lead_time_days > 0),
  unit_cost numeric(14, 4) check (unit_cost is null or unit_cost >= 0),
  created_at timestamptz not null default now(),
  primary key (facility_id, supplier_id, medicine_id),
  foreign key (facility_id, supplier_id)
    references public.suppliers (facility_id, id) on delete restrict
);

create index supplier_medicines_facility_medicine_idx
  on public.supplier_medicines (facility_id, medicine_id);

alter table public.inventory_batches
  add constraint inventory_batches_positive_quantity_check
  check (quantity_on_hand > 0)
  not valid;

alter table public.supplier_medicines enable row level security;
grant select, insert, update on public.supplier_medicines to authenticated;

create policy "facility members can read supplier medicine availability"
  on public.supplier_medicines for select to authenticated
  using (public.is_facility_member(facility_id));
create policy "facility admins can add supplier medicine availability"
  on public.supplier_medicines for insert to authenticated
  with check (public.has_facility_role(facility_id, array['owner', 'admin']));
create policy "facility admins can update supplier medicine availability"
  on public.supplier_medicines for update to authenticated
  using (public.has_facility_role(facility_id, array['owner', 'admin']))
  with check (public.has_facility_role(facility_id, array['owner', 'admin']));

alter table public.procurement_orders
  add constraint procurement_orders_supplier_medicine_fk
  foreign key (facility_id, supplier_id, medicine_id)
  references public.supplier_medicines (facility_id, supplier_id, medicine_id)
  on delete restrict
  not valid;
