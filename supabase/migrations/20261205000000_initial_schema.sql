create table public.facilities (
  id uuid primary key default gen_random_uuid(),
  facility_code text not null unique check (length(trim(facility_code)) > 0),
  name text not null check (length(trim(name)) > 0),
  facility_type text not null check (
    facility_type in ('hospital', 'clinic', 'warehouse', 'pharmacy', 'other')
  ),
  address text,
  city text,
  region text,
  country_code char(2) check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  timezone text not null default 'UTC',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.facility_members (
  facility_id uuid not null references public.facilities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'planner', 'viewer')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (facility_id, user_id)
);

create table public.medicines (
  id uuid primary key default gen_random_uuid(),
  generic_name text not null check (length(trim(generic_name)) > 0),
  brand_name text,
  strength text,
  dosage_form text not null check (length(trim(dosage_form)) > 0),
  unit_of_measure text not null check (length(trim(unit_of_measure)) > 0),
  atc_code text,
  created_at timestamptz not null default now(),
  unique (generic_name, strength, dosage_form)
);

create table public.inventory_batches (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  medicine_id uuid not null references public.medicines (id) on delete restrict,
  batch_number text not null check (length(trim(batch_number)) > 0),
  manufactured_on date,
  expires_on date not null,
  quantity_on_hand numeric(14, 3) not null check (quantity_on_hand >= 0),
  unit_cost numeric(14, 4) check (unit_cost is null or unit_cost >= 0),
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (facility_id, medicine_id, batch_number),
  check (manufactured_on is null or manufactured_on <= expires_on)
);

create table public.consumption_records (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  medicine_id uuid not null references public.medicines (id) on delete restrict,
  recorded_on date not null,
  quantity numeric(14, 3) not null check (quantity > 0),
  source text not null default 'manual' check (source in ('manual', 'import', 'system')),
  source_reference text,
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (facility_id, source_reference)
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  name text not null check (length(trim(name)) > 0),
  supplier_code text,
  contact_email text,
  contact_phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (facility_id, id),
  unique (facility_id, supplier_code)
);

create table public.transfer_proposals (
  id uuid primary key default gen_random_uuid(),
  from_facility_id uuid not null references public.facilities (id) on delete restrict,
  to_facility_id uuid not null references public.facilities (id) on delete restrict,
  medicine_id uuid not null references public.medicines (id) on delete restrict,
  quantity numeric(14, 3) not null check (quantity > 0),
  status text not null default 'proposed' check (
    status in ('proposed', 'accepted', 'rejected', 'in_transit', 'completed', 'cancelled')
  ),
  requested_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_facility_id <> to_facility_id)
);

create table public.transfer_events (
  id uuid primary key default gen_random_uuid(),
  transfer_proposal_id uuid not null references public.transfer_proposals (id) on delete restrict,
  event_type text not null check (
    event_type in (
      'proposal_created',
      'proposal_accepted',
      'proposal_rejected',
      'shipment_dispatched',
      'shipment_received',
      'proposal_cancelled'
    )
  ),
  details jsonb not null default '{}'::jsonb,
  changed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.procurement_orders (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete restrict,
  supplier_id uuid not null,
  medicine_id uuid not null references public.medicines (id) on delete restrict,
  order_number text not null check (length(trim(order_number)) > 0),
  quantity numeric(14, 3) not null check (quantity > 0),
  status text not null default 'draft' check (
    status in ('draft', 'submitted', 'confirmed', 'partially_received', 'received', 'cancelled')
  ),
  ordered_on date not null default current_date,
  expected_delivery_on date,
  requested_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (facility_id, order_number),
  foreign key (facility_id, supplier_id)
    references public.suppliers (facility_id, id) on delete restrict,
  check (expected_delivery_on is null or expected_delivery_on >= ordered_on)
);

create index inventory_batches_facility_medicine_idx
  on public.inventory_batches (facility_id, medicine_id);
create index inventory_batches_expiry_idx
  on public.inventory_batches (facility_id, expires_on);
create index consumption_records_facility_medicine_date_idx
  on public.consumption_records (facility_id, medicine_id, recorded_on desc);
create index suppliers_facility_active_idx
  on public.suppliers (facility_id, is_active);
create index transfer_proposals_source_status_idx
  on public.transfer_proposals (from_facility_id, status, created_at desc);
create index transfer_proposals_destination_status_idx
  on public.transfer_proposals (to_facility_id, status, created_at desc);
create index transfer_proposals_medicine_idx
  on public.transfer_proposals (medicine_id);
create index transfer_events_proposal_created_idx
  on public.transfer_events (transfer_proposal_id, created_at);
create index procurement_orders_facility_status_idx
  on public.procurement_orders (facility_id, status, ordered_on desc);
create index procurement_orders_supplier_idx
  on public.procurement_orders (facility_id, supplier_id);

create function public.is_facility_member(target_facility_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.facility_members fm
    where fm.facility_id = target_facility_id
      and fm.user_id = (select auth.uid())
      and fm.is_active
  );
$$;

create function public.has_facility_role(
  target_facility_id uuid,
  allowed_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.facility_members fm
    where fm.facility_id = target_facility_id
      and fm.user_id = (select auth.uid())
      and fm.is_active
      and fm.role = any (allowed_roles)
  );
$$;

revoke all on function public.is_facility_member(uuid) from public;
grant execute on function public.is_facility_member(uuid) to authenticated;
revoke all on function public.has_facility_role(uuid, text[]) from public;
grant execute on function public.has_facility_role(uuid, text[]) to authenticated;

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger facilities_set_updated_at
  before update on public.facilities
  for each row execute function public.set_updated_at();
create trigger inventory_batches_set_updated_at
  before update on public.inventory_batches
  for each row execute function public.set_updated_at();
create trigger suppliers_set_updated_at
  before update on public.suppliers
  for each row execute function public.set_updated_at();
create trigger transfer_proposals_set_updated_at
  before update on public.transfer_proposals
  for each row execute function public.set_updated_at();
create trigger procurement_orders_set_updated_at
  before update on public.procurement_orders
  for each row execute function public.set_updated_at();

alter table public.facilities enable row level security;
alter table public.facility_members enable row level security;
alter table public.medicines enable row level security;
alter table public.inventory_batches enable row level security;
alter table public.consumption_records enable row level security;
alter table public.suppliers enable row level security;
alter table public.transfer_proposals enable row level security;
alter table public.transfer_events enable row level security;
alter table public.procurement_orders enable row level security;

grant select, update on public.facilities to authenticated;
grant select on public.facility_members, public.medicines to authenticated;
grant select, insert, update on public.inventory_batches to authenticated;
grant select, insert on public.consumption_records to authenticated;
grant select, insert, update on public.suppliers to authenticated;
grant select, insert on public.transfer_proposals to authenticated;
grant update (status) on public.transfer_proposals to authenticated;
grant select, insert on public.transfer_events to authenticated;
grant select, insert on public.procurement_orders to authenticated;
grant update (status, expected_delivery_on) on public.procurement_orders to authenticated;

create policy "facility members can read their facilities"
  on public.facilities for select to authenticated
  using (public.is_facility_member(id));
create policy "facility members can update their facilities"
  on public.facilities for update to authenticated
  using (public.has_facility_role(id, array['owner', 'admin']))
  with check (public.has_facility_role(id, array['owner', 'admin']));

create policy "users can read their own facility memberships"
  on public.facility_members for select to authenticated
  using (user_id = (select auth.uid()));

create policy "authenticated users can read the medicine catalog"
  on public.medicines for select to authenticated
  using (true);

create policy "facility members can read inventory batches"
  on public.inventory_batches for select to authenticated
  using (public.is_facility_member(facility_id));
create policy "facility members can add inventory batches"
  on public.inventory_batches for insert to authenticated
  with check (public.has_facility_role(facility_id, array['owner', 'admin', 'planner']));
create policy "facility members can update inventory batches"
  on public.inventory_batches for update to authenticated
  using (public.has_facility_role(facility_id, array['owner', 'admin', 'planner']))
  with check (public.has_facility_role(facility_id, array['owner', 'admin', 'planner']));

create policy "facility members can read consumption records"
  on public.consumption_records for select to authenticated
  using (public.is_facility_member(facility_id));
create policy "facility members can add consumption records"
  on public.consumption_records for insert to authenticated
  with check (
    public.has_facility_role(facility_id, array['owner', 'admin', 'planner'])
    and (recorded_by is null or recorded_by = (select auth.uid()))
  );

create policy "facility members can read their suppliers"
  on public.suppliers for select to authenticated
  using (public.is_facility_member(facility_id));
create policy "facility members can add their suppliers"
  on public.suppliers for insert to authenticated
  with check (public.has_facility_role(facility_id, array['owner', 'admin']));
create policy "facility members can update their suppliers"
  on public.suppliers for update to authenticated
  using (public.has_facility_role(facility_id, array['owner', 'admin']))
  with check (public.has_facility_role(facility_id, array['owner', 'admin']));

create policy "members of either facility can read transfer proposals"
  on public.transfer_proposals for select to authenticated
  using (
    public.is_facility_member(from_facility_id)
    or public.is_facility_member(to_facility_id)
  );
create policy "source facility members can propose transfers"
  on public.transfer_proposals for insert to authenticated
  with check (
    public.has_facility_role(from_facility_id, array['owner', 'admin', 'planner'])
    and (requested_by is null or requested_by = (select auth.uid()))
  );
create policy "members of either facility can update transfer proposals"
  on public.transfer_proposals for update to authenticated
  using (
    public.has_facility_role(from_facility_id, array['owner', 'admin', 'planner'])
    or public.has_facility_role(to_facility_id, array['owner', 'admin', 'planner'])
  )
  with check (
    (
      public.has_facility_role(from_facility_id, array['owner', 'admin', 'planner'])
      or public.has_facility_role(to_facility_id, array['owner', 'admin', 'planner'])
    )
  );

create policy "members of either facility can read transfer events"
  on public.transfer_events for select to authenticated
  using (
    exists (
      select 1
      from public.transfer_proposals tp
      where tp.id = transfer_proposal_id
        and (
          public.is_facility_member(tp.from_facility_id)
          or public.is_facility_member(tp.to_facility_id)
        )
    )
  );
create policy "members of either facility can add transfer events"
  on public.transfer_events for insert to authenticated
  with check (
    (changed_by is null or changed_by = (select auth.uid()))
    and exists (
      select 1
      from public.transfer_proposals tp
      where tp.id = transfer_proposal_id
        and (
          public.has_facility_role(tp.from_facility_id, array['owner', 'admin', 'planner'])
          or public.has_facility_role(tp.to_facility_id, array['owner', 'admin', 'planner'])
        )
    )
  );

create policy "facility members can read procurement orders"
  on public.procurement_orders for select to authenticated
  using (public.is_facility_member(facility_id));
create policy "facility members can create procurement orders"
  on public.procurement_orders for insert to authenticated
  with check (
    public.has_facility_role(facility_id, array['owner', 'admin', 'planner'])
    and (requested_by is null or requested_by = (select auth.uid()))
  );
create policy "facility members can update procurement orders"
  on public.procurement_orders for update to authenticated
  using (public.has_facility_role(facility_id, array['owner', 'admin', 'planner']))
  with check (public.has_facility_role(facility_id, array['owner', 'admin', 'planner']));
