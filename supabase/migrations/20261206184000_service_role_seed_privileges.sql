begin;

grant usage on schema public to service_role;

grant select, insert on table
  public.facilities,
  public.medicines,
  public.suppliers,
  public.supplier_medicines,
  public.inventory_batches,
  public.consumption_records,
  public.facility_members
to service_role;

commit;