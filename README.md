# AushadhiSetu

**Bridging Supply. Preventing Shortages.**

AushadhiSetu is a hackathon prototype for healthcare supply intelligence: medicine availability, shortage prevention, inventory-waste reduction, and resource redistribution between facilities. It is not a clinically validated system. It contains synthetic healthcare supply data only and no patient information.

## Project foundation

- Next.js App Router, strict TypeScript, Tailwind CSS 4, shadcn/ui, and Lucide.
- Responsive application shell and navigation for Dashboard, Inventory, Expiry Intelligence, Predictions, Redistribution, Procurement, AI Intelligence, Scenario Simulator, and Reports.
- Email/password Supabase sign-in, session refresh through the Next.js proxy, protected application routes, and membership-gated facility access.
- Inventory, Predictions, and Expiry Intelligence use authenticated server-side Supabase queries and the signed-in user's RLS access. Forecasting and expiry projections are enabled only for the completely verified synthetic fixture; real-world forecast evidence remains gated.
- Runtime-validated Supabase browser/server clients. Application clients use only the publishable/anon key; the seed-only secret key is never used for normal application requests.
- PostgreSQL migrations for facilities, facility memberships, medicines, inventory batches, consumption, suppliers, supplier–medicine lead times, transfers, transfer events, and procurement orders.
- Deterministic synthetic seed generator and focused validation tests.

## Requirements

- Node.js 20.9 or later
- npm
- A Supabase project to run migrations or seed data

## Run the application

```bash
npm install
npm run dev
```

Open [[http://aushadhisetu-ten.vercel.app/](https://aushadhisetu-ten.vercel.app/)]. Configure the public Supabase URL and publishable/anon key, then sign in with an account provisioned by your Supabase administrator. Public self-registration is not implemented.

## Supabase setup

1. Copy `.env.example` to `.env.local`.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` to your project URL and publishable/anon key. This public key is used by both SSR and browser clients; database access is guarded by RLS.
3. Apply the application migrations in order using your Supabase project's SQL editor:
   - `supabase/migrations/20261205000000_initial_schema.sql`
   - `supabase/migrations/20261205213000_supplier_medicine_lead_times.sql`
   The follow-up migration adds supplier–medicine-specific lead times and a positive-quantity check for new or updated inventory batches. The check is `NOT VALID` so pre-existing zero-quantity rows are neither rewritten nor used to block migration. The separate `20261206184000_service_role_seed_privileges.sql` migration is only needed if running the synthetic seed script.
4. In Supabase Auth, enable the Email provider and create/invite users through an authorized administrative workflow. The application has no public self-registration.
5. Add active rows in `facility_members` for each user and facility they may access. `owner`, `admin`, and `planner` can perform the writes allowed by the database policies; `viewer` is read-only. RLS remains authoritative even if a user bypasses the application UI.
6. To load the optional synthetic dataset, set `SUPABASE_SECRET_KEY` in your local `.env.local` and run:

   ```bash
   npm run seed:synthetic
   ```

   The seed script runs only in Node.js. The secret key is never placed in a `NEXT_PUBLIC_*` variable or included in browser bundles. It validates each existing row after insert-only upserts; mismatched seed IDs or natural-key conflicts stop the process rather than overwriting existing data. If a run is interrupted, rerunning it is safe.

   By default, the seed creates no auth users or facility memberships. To make the seeded facilities visible to an existing account, set `SYNTHETIC_SEED_USER_ID` to that account's Supabase Auth UUID before running the seed. It adds `viewer` memberships only when no membership exists; conflicting existing memberships cause verification to fail rather than being changed. Remove the optional value if access should be provisioned separately.

The sign-in route is `/sign-in`. Authenticated pages require a verified Supabase session and at least one active facility membership; users without one are sent to `/access-denied`. Session refresh is handled by `src/proxy.ts`. The server and browser clients both use the public key and cookie-backed session. Never use a service-role/secret key in application clients, frontend code, or `NEXT_PUBLIC_*` variables. Do not apply a database reset command to a project containing data you need to preserve.

## Synthetic dataset

`src/lib/synthetic-data.ts` generates a fixed dataset anchored at **2026-12-05**:

- 8 fictional hospitals, district hospitals, community/primary health centres, and urban clinics.
- 20 medicines, including paracetamol 500 mg, amoxicillin 500 mg, azithromycin 500 mg, metformin 500 mg, amlodipine 5 mg, ORS sachets, cetirizine 10 mg, ibuprofen 400 mg, omeprazole 20 mg, and salbutamol inhalers.
- 5 fictional suppliers and facility-specific supplier–medicine lead times.
- More than 100 positive-quantity batches, with valid facility/medicine references and selected near-expiry lots.
- 90 daily, non-negative consumption records for each facility–medicine pair (14,400 records total), with stable rates, gradual increases, and deterministic demand spikes.
- A paracetamol example with 5 units at Facility A, 100 usable units at Facility B, and 20 units at Facility C. Facility A's seeded historical demand averages above two units per day; Facility B's recent consumption leaves enough stock for a possible transfer. A long-lead supplier is associated with Facility A's paracetamol.
- High historical demand alongside adequate stock and medicines approaching expiry. These are sample conditions only—not forecasts, recommendations, or clinical guidance.

The seed is repeatable and stable; it does not generate random values at application runtime. Seed dates do not roll forward automatically, so use this as a dated demo dataset and regenerate/extend it deliberately if a later reference date is needed.

## Expiry Intelligence demo

The protected `/expiry-intelligence` page evaluates fixture v1 as of **2026-12-05** and requires a complete, authenticated verification of persisted facility, medicine, consumption, and inventory rows. A local manifest alone does not enable the analysis. Expiry on the evaluation date remains usable through that date; earlier expiry dates are treated as expired and excluded from available stock.

Batch exposure uses the existing verified trend-adjusted daily consumption forecast and allocates demand once per facility–medicine–day in FEFO order. Projected residual quantities are simulated, not guaranteed wastage. Quantities are reported per facility and medicine and are never totalled across medicines or units.

Prototype-only risk heuristics are centralized in `src/lib/expiry-intelligence/analyze.ts`: expired positive stock or at least 25% of a batch projected to remain is Critical; at least 10% and below 25% is High; above 0% and below 10% is Medium; zero projected remainder is Low. These cutoffs are not clinical, regulatory, or operational standards. Potential receiving-facility stockout dates are review evidence only; no transfer is recommended or executed, and recipient safety stock is not configured.

## Redistribution Intelligence demo

The protected `/redistribution` page uses the authenticated stockout service and persisted fixture verification, then reuses the expiry analyzer's usable batch set. It only displays human-review suggestions when the complete synthetic fixture and all forecast evidence pass verification. Real-world redistribution remains withheld.

The prototype assumes a 7-day donor demand reserve, a 14-day recipient coverage target, and Urgent priority for recipient stockouts projected within 7 days. These values are centralized and configurable in `src/lib/redistribution/analyze.ts`; they are not configured facility policies or clinical/operational standards. A forecast confidence score is not available, so eligibility is based on verified fixture evidence and usable forecast statuses. Suggestions use whole inventory units, allocate source batches FEFO, and are capped by donor surplus, recipient need, and projected demand through each source expiry. Transfer timing is assumed immediate; distance, transit, delivery dates, approvals, and execution are not modeled. No transfer or other database write is performed.

## Procurement Intelligence demo

The protected `/procurement` page requires the complete persisted synthetic fixture to pass verification, then reuses verified forecasts, the expiry analyzer's FEFO-projected remainder, and the redistribution analyzer's globally bounded proposals. Projected stock expected to remain unused at expiry within the coverage window is excluded; proposed inbound quantities are added and proposed outbound quantities deducted once before residual need is calculated. Real-world procurement recommendations remain withheld.

The demo targets 14 days of trend-adjusted consumption, reusing the redistribution coverage heuristic; priorities follow the existing 7-day Urgent and 14-day High cutoffs, with other needs marked Medium. These are configurable prototype assumptions, not established procurement policies. Suggested quantities are whole units. Supplier options are authenticated, facility-scoped supplier–medicine relationships only; they do not establish supplier stock availability. Lead times, prices, budgets, delivery dates, and purchase-order statuses are not modeled, and no purchase order is created or submitted.

## Integrated dashboard

The protected home route (`/`) composes one authenticated stockout dashboard with the existing expiry, redistribution, and procurement services. It reuses the same verified forecast context between those services, and reports service errors or withheld evidence explicitly instead of substituting zeroes. Summary counts come from those service outputs; expiry exposure is grouped by medicine and unit and is never totalled across unlike quantities. Redistribution opportunities count once per recommendation, including when a selected facility is either donor or recipient. Procurement needs remain the analyzer's residual quantities after proposed redistribution.

The facility selector applies to every overview section. Forecast and expiry rows are restricted to that facility, transfer opportunities include its donor or recipient role, and procurement displays needs assigned to that facility; redistribution allocations remain globally evaluated so filtering does not imply a different network-wide transfer plan. The dashboard is labeled `SIMULATED SUPPLY INTELLIGENCE`, displays the fixture evaluation date, and requires complete persisted fixture verification. Its projections are historical simulations for human review, not live clinical, inventory-count, transfer, or procurement decisions.

## Inventory receiving

Inventory receiving is implemented on the protected Inventory page. A signed-in user with an active `owner`, `admin`, or `planner` membership for a facility can submit a medicine, positive quantity, batch/lot number, optional manufacturing date, expiry date, and received date. The server validates the values, checks the user's membership and medicine, and inserts through the authenticated Supabase server client. Existing lots are not overwritten; the existing facility/medicine/batch uniqueness constraint rejects duplicates. Database RLS remains authoritative, and viewers cannot receive stock.

Automated unit tests cover valid input and insert mapping, zero and negative quantities, date validation, missing medicines, viewer and facility authorization, duplicate-lot conflicts, and database errors (`src/lib/inventory/receive-stock.test.ts`). Live verification could not complete a successful insert or duplicate-lot check: the available account had active `viewer` memberships at all eight facilities, and no authorized owner, admin, or planner account was available for testing. A valid-shaped viewer receipt attempt was rejected with HTTP 403; zero and negative quantities were rejected with HTTP 400. The inventory row count remained 163, and no test rows were created. No RLS permissions were bypassed or changed.

The current receiving form does not capture supplier or unit-cost information. The database has no supplier field on inventory batches, and unit cost is stored as unknown (`null`).

## Scripts and tests

```bash
npm run dev             # Start the Next.js development server
npm run typecheck       # Generate Next route types and run strict TypeScript
npm run lint            # Run ESLint
npm test                # Run Vitest unit tests
npm run build           # Create a production build
npm run seed:synthetic   # Insert and verify the deterministic dataset
```

Tests cover sign-in credential validation, active facility membership and role decisions, Supabase row mapping, inventory aggregation, stock receipt validation and authorization, batch constraints, query error propagation, environment validation, seed repeatability, relational integrity, scenario stock levels, and daily history completeness.

## Data access and limitations

Queries are server-side, validate returned Supabase records, report query errors, and paginate inventory, consumption history, suppliers, and supplier–medicine relationships. RLS requires active facility membership for facility data; the medicines catalog is readable to authenticated users. Real-world forecasting, expiry projections, redistribution, and procurement recommendations remain withheld until genuine history-completeness and physical inventory-count evidence are available. Expiry, redistribution, and procurement projections are historical synthetic estimates only. Synthetic analytics must not be represented as real-world operational predictions, clinical guidance, or operational decision support. Procurement suggestions do not create or submit orders, and transfer persistence/execution is not implemented. The seed does not apply migrations, create users, or assert that a database has been migrated. AI recommendations and reports are not implemented.
