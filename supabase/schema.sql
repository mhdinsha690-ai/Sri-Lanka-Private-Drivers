-- =====================================================================
--  Euro Asia | Sri Lanka Private Driver — Travel Operations Platform
--  Supabase database, version 2 (spec v2, 13 Dec 2026)
--
--  HOW TO RUN
--    Supabase dashboard > SQL Editor > New query > paste this whole file > Run.
--    Run it once on a fresh project. It creates every enum, table, function,
--    trigger, Row Level Security policy and the starting data (roles,
--    permissions, places, templates, terms, reminder rules, settings).
--
--  AFTER RUNNING
--    Create the first Admin login with:  npm run create-admin
--    (see README.md). Worker accounts are only ever created server-side.
--
--  To start over on a test project, run supabase/reset.sql first.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. Enums
-- ---------------------------------------------------------------------
create type public.lead_stage as enum (
  'new_entry', 'greetings_itinerary', 'quotation', 'inquiry', 'confirmation',
  'confirmation_details', 'sending_pdf', 'all_done', 'lost', 'cancelled'
);
create type public.brand_type          as enum ('euro_asia', 'sl_private_driver');
create type public.actor_type          as enum ('worker', 'guest', 'system');
create type public.place_category      as enum ('heritage', 'nature', 'wildlife', 'beach', 'hill_country', 'city', 'temple', 'train', 'adventure', 'airport', 'other');
create type public.vehicle_status      as enum ('pending_review', 'available', 'on_tour', 'maintenance', 'inactive');
create type public.driver_status       as enum ('pending_review', 'active', 'inactive');
create type public.quotation_status    as enum ('draft', 'sent', 'viewed', 'accepted', 'declined', 'expired', 'superseded');
create type public.booking_status      as enum ('confirmed', 'ongoing', 'completed', 'cancelled');
create type public.updater_type        as enum ('worker', 'guest');
create type public.payment_type        as enum ('first_50', 'final_50', 'other');
create type public.payment_method      as enum ('cash', 'bank_transfer', 'card', 'other');
create type public.reminder_anchor     as enum ('tour_start', 'tour_end', 'quotation_sent', 'lead_created');
create type public.reminder_status     as enum ('pending', 'done', 'snoozed', 'dismissed');
create type public.change_request_status as enum ('open', 'approved', 'rejected');

-- ---------------------------------------------------------------------
-- 1. Small utilities
-- ---------------------------------------------------------------------

-- Long random token (64 hex chars, ~244 bits) for public links.
create or replace function public.gen_token()
returns text language sql volatile set search_path = public as $$
  select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
$$;

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function public.stage_label(p_stage public.lead_stage)
returns text language sql immutable set search_path = public as $$
  select case p_stage
    when 'new_entry'            then 'New entry'
    when 'greetings_itinerary'  then 'Greetings / Itinerary'
    when 'quotation'            then 'Quotation'
    when 'inquiry'              then 'Inquiry'
    when 'confirmation'         then 'Confirmation'
    when 'confirmation_details' then 'Confirmation details'
    when 'sending_pdf'          then 'Sending PDF'
    when 'all_done'             then 'All done'
    when 'lost'                 then 'Lost'
    when 'cancelled'            then 'Cancelled'
  end;
$$;

-- Replace {placeholders} in a template with values from a json object.
create or replace function public.fill_placeholders(p_text text, p_vals jsonb)
returns text language plpgsql immutable set search_path = public as $$
declare
  k text;
  v text;
  r text := p_text;
begin
  if r is null then
    return null;
  end if;
  for k, v in select key, value from jsonb_each_text(coalesce(p_vals, '{}'::jsonb)) loop
    r := replace(r, '{' || k || '}', coalesce(v, ''));
  end loop;
  return r;
end $$;

-- ---------------------------------------------------------------------
-- 2. Group A. Access: roles, permissions, workers
-- ---------------------------------------------------------------------
create table public.roles (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  name        text not null,
  description text,
  is_system   boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Catalogue of permission keys (shown as tick boxes in Admin > Roles).
create table public.permissions (
  key        text primary key,
  group_name text not null,
  label      text not null,
  sort_order int  not null default 0
);

create table public.role_permissions (
  role_id    uuid not null references public.roles(id) on delete cascade,
  permission text not null references public.permissions(key) on delete cascade on update cascade,
  primary key (role_id, permission)
);

-- One row per person who logs in (staff and drivers). Linked to Supabase Auth.
-- No password column: Supabase Auth stores the hash.
create table public.workers (
  id                   uuid primary key references auth.users(id) on delete cascade,
  username             text not null unique check (username ~ '^[a-z0-9._]{3,32}$'),
  full_name            text not null,
  phone                text,
  email                text,
  role_id              uuid not null references public.roles(id),
  photo_key            text,
  is_active            boolean not null default true,
  must_change_password boolean not null default true,
  last_login_at        timestamptz,
  created_by           uuid references public.workers(id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index workers_role_idx on public.workers(role_id);

-- Failed / successful login attempts (used to lock a username for a while).
create table public.login_attempts (
  id         bigint generated always as identity primary key,
  username   text not null,
  success    boolean not null,
  ip         text,
  created_at timestamptz not null default now()
);
create index login_attempts_user_idx on public.login_attempts(username, created_at desc);

-- Key/value settings edited in Admin > Settings.
create table public.settings (
  key         text primary key,
  value       jsonb not null,
  description text,
  updated_by  uuid references public.workers(id) on delete set null,
  updated_at  timestamptz not null default now()
);

-- Counters for lead codes and tour numbers.
create table public.counters (
  key   text primary key,
  value bigint not null
);

-- ---------------------------------------------------------------------
-- 3. Permission helpers (used by RLS policies and functions)
-- ---------------------------------------------------------------------
create or replace function public.is_active_worker()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from workers where id = auth.uid() and is_active);
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from workers w join roles r on r.id = w.role_id
    where w.id = auth.uid() and w.is_active and r.key = 'admin'
  );
$$;

-- has_permission('quotations.create'). Admin always has every permission.
create or replace function public.has_permission(p_permission text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from workers w
    join roles r on r.id = w.role_id
    left join role_permissions rp on rp.role_id = w.role_id and rp.permission = p_permission
    where w.id = auth.uid()
      and w.is_active
      and (r.key = 'admin' or rp.permission is not null)
  );
$$;

create or replace function public.current_worker_role_id()
returns uuid language sql stable security definer set search_path = public as $$
  select role_id from workers where id = auth.uid() and is_active;
$$;

create or replace function public.my_permissions()
returns setof text language sql stable security definer set search_path = public as $$
  select p.key
  from permissions p
  where has_permission(p.key);
$$;

create or replace function public.next_counter(p_key text, p_start bigint default 0)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v bigint;
begin
  insert into counters(key, value) values (p_key, p_start + 1)
  on conflict (key) do update set value = counters.value + 1
  returning value into v;
  return v;
end $$;

create or replace function public.setting(p_key text)
returns jsonb language sql stable security definer set search_path = public as $$
  select value from settings where key = p_key;
$$;

-- ---------------------------------------------------------------------
-- 4. Group B. Customers and pipeline
-- ---------------------------------------------------------------------
create table public.customers (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null,
  whatsapp   text,
  email      text,
  country    text,
  photo_key  text,
  source     text not null default 'whatsapp',
  notes      text,
  created_by uuid references public.workers(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customers_whatsapp_idx on public.customers(whatsapp);
create index customers_name_idx on public.customers(lower(full_name));

-- A case: one row per trip request. Holds the stage and the current owner.
create table public.leads (
  id               uuid primary key default gen_random_uuid(),
  code             text unique,
  customer_id      uuid not null references public.customers(id) on delete restrict,
  stage            public.lead_stage not null default 'new_entry',
  stage_changed_at timestamptz not null default now(),
  previous_stage   public.lead_stage,
  owner_role_id    uuid references public.roles(id) on delete set null,
  owner_worker_id  uuid references public.workers(id) on delete set null,
  owner_due_date   date,
  brand            public.brand_type not null default 'euro_asia',
  trip_summary     text,
  first_message    text,
  expected_start   date,
  expected_end     date,
  passengers       int check (passengers is null or passengers > 0),
  lost_reason      text,
  booking_id       uuid,  -- FK added after bookings exists
  closed_at        timestamptz,
  created_by       uuid references public.workers(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index leads_stage_idx on public.leads(stage);
create index leads_owner_role_idx on public.leads(owner_role_id);
create index leads_owner_worker_idx on public.leads(owner_worker_id);
create index leads_customer_idx on public.leads(customer_id);

-- History. Append only: rows are never edited or deleted by normal users.
create table public.lead_events (
  id              bigint generated always as identity primary key,
  lead_id         uuid not null references public.leads(id) on delete cascade,
  event_type      text not null,
  stage           public.lead_stage,
  title           text not null,
  body            text,
  actor_type      public.actor_type not null default 'worker',
  actor_worker_id uuid references public.workers(id) on delete set null,
  from_role_id    uuid references public.roles(id) on delete set null,
  to_role_id      uuid references public.roles(id) on delete set null,
  data            jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);
create index lead_events_lead_idx on public.lead_events(lead_id, created_at desc);
create index lead_events_type_idx on public.lead_events(event_type);

create table public.message_templates (
  id         uuid primary key default gen_random_uuid(),
  stage      public.lead_stage,
  title      text not null,
  body       text not null,
  is_active  boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 5. Group C. Catalog and fleet
-- ---------------------------------------------------------------------
create table public.places (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null,
  district             text,
  category             public.place_category not null default 'other',
  description          text,
  lat                  numeric(9,6) not null check (lat between -90 and 90),
  lng                  numeric(9,6) not null check (lng between -180 and 180),
  photo_key            text,
  typical_duration_min int check (typical_duration_min is null or typical_duration_min >= 0),
  is_active            boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index places_active_idx on public.places(is_active, name);

create table public.itinerary_templates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  days        int not null default 1 check (days > 0),
  description text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.template_stops (
  id          uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.itinerary_templates(id) on delete cascade,
  day_number  int not null default 1 check (day_number > 0),
  sort_order  int not null default 0,
  place_id    uuid not null references public.places(id) on delete cascade,
  note        text
);
create index template_stops_template_idx on public.template_stops(template_id, day_number, sort_order);

create table public.vehicle_types (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  seat_capacity int not null check (seat_capacity > 0),
  animation_key text not null default 'car',
  image_key     text,
  sort_order    int not null default 0
);

create table public.vehicles (
  id              uuid primary key default gen_random_uuid(),
  vehicle_type_id uuid not null references public.vehicle_types(id),
  model           text not null,
  plate_number    text not null unique,
  colour          text,
  year            int check (year is null or year between 1950 and 2100),
  seats           int check (seats is null or seats > 0),
  photo_key       text,
  status          public.vehicle_status not null default 'available',
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.drivers (
  id               uuid primary key default gen_random_uuid(),
  worker_id        uuid unique references public.workers(id) on delete set null,
  full_name        text not null,
  phone            text,
  whatsapp         text,
  email            text,
  photo_key        text,
  sltda_license_no text,
  languages        text[] not null default '{}',
  status           public.driver_status not null default 'active',
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Many-to-many: several drivers per vehicle; a driver can use several vehicles.
create table public.vehicle_drivers (
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  driver_id  uuid not null references public.drivers(id) on delete cascade,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (vehicle_id, driver_id)
);
create unique index vehicle_drivers_one_primary on public.vehicle_drivers(vehicle_id) where is_primary;
create index vehicle_drivers_driver_idx on public.vehicle_drivers(driver_id);

create table public.driver_invites (
  id         uuid primary key default gen_random_uuid(),
  token      text not null unique default public.gen_token(),
  note       text,
  expires_at timestamptz not null default (now() + interval '7 days'),
  used_at    timestamptz,
  driver_id  uuid references public.drivers(id) on delete set null,
  created_by uuid references public.workers(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 6. Group F (part). Terms are needed before quotations
-- ---------------------------------------------------------------------
create table public.agreement_terms (
  id             uuid primary key default gen_random_uuid(),
  version        int not null unique,
  price_includes text[] not null default '{}',
  price_excludes text[] not null default '{}',
  payment_terms  text[] not null default '{}',
  is_current     boolean not null default false,
  created_by     uuid references public.workers(id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now()
);
create unique index agreement_terms_one_current on public.agreement_terms(is_current) where is_current;

-- ---------------------------------------------------------------------
-- 7. Group D. Quotations
-- ---------------------------------------------------------------------
create table public.quotations (
  id              uuid primary key default gen_random_uuid(),
  lead_id         uuid not null references public.leads(id) on delete cascade,
  version         int not null,
  status          public.quotation_status not null default 'draft',
  public_token    text not null unique default public.gen_token(),
  link_expires_at timestamptz,
  brand           public.brand_type,
  greeting_text   text,
  tour_start      date,
  tour_end        date,
  passengers      int check (passengers is null or passengers > 0),
  vehicle_type_id uuid references public.vehicle_types(id),
  vehicle_id      uuid references public.vehicles(id) on delete set null,
  driver_id       uuid references public.drivers(id) on delete set null,
  total_price     numeric(12,2) check (total_price is null or total_price >= 0),
  currency        text not null default 'USD',
  complimentary   text[] not null default '{}',
  terms_id        uuid references public.agreement_terms(id),
  pdf_key         text,
  internal_note   text,
  sent_at         timestamptz,
  first_viewed_at timestamptz,
  last_viewed_at  timestamptz,
  view_count      int not null default 0,
  accepted_at     timestamptz,
  accepted_name   text,
  declined_at     timestamptz,
  decline_reason  text,
  superseded_by   uuid references public.quotations(id) on delete set null,
  created_by      uuid references public.workers(id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (lead_id, version),
  check (tour_end is null or tour_start is null or tour_end >= tour_start)
);
create index quotations_lead_idx on public.quotations(lead_id, version desc);
create index quotations_status_idx on public.quotations(status);

create table public.quotation_stops (
  id           uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations(id) on delete cascade,
  day_number   int not null default 1 check (day_number > 0),
  sort_order   int not null default 0,
  place_id     uuid references public.places(id) on delete set null,
  custom_title text,
  note         text,
  start_time   time,
  check (place_id is not null or custom_title is not null)
);
create index quotation_stops_q_idx on public.quotation_stops(quotation_id, day_number, sort_order);

-- ---------------------------------------------------------------------
-- 8. Group E. Bookings
-- ---------------------------------------------------------------------
create table public.bookings (
  id                uuid primary key default gen_random_uuid(),
  tour_number       text not null unique,
  lead_id           uuid not null references public.leads(id) on delete restrict,
  quotation_id      uuid references public.quotations(id) on delete set null,
  customer_id       uuid not null references public.customers(id) on delete restrict,
  brand             public.brand_type not null default 'euro_asia',
  status            public.booking_status not null default 'confirmed',
  tour_start        date not null,
  tour_end          date not null,
  passengers        int check (passengers is null or passengers > 0),
  vehicle_type_id   uuid references public.vehicle_types(id),
  vehicle_model     text,
  vehicle_id        uuid references public.vehicles(id) on delete set null,
  driver_id         uuid references public.drivers(id) on delete set null,
  total_price       numeric(12,2) check (total_price is null or total_price >= 0),
  currency          text not null default 'USD',
  terms_id          uuid references public.agreement_terms(id),
  agreement_pdf_key text,
  agreement_sent_at timestamptz,
  tracking_token    text not null unique default public.gen_token(),
  cancel_reason     text,
  created_by        uuid references public.workers(id) on delete set null default auth.uid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (tour_end >= tour_start)
);
create index bookings_dates_idx on public.bookings(tour_start, tour_end);
create index bookings_driver_idx on public.bookings(driver_id);
create index bookings_vehicle_idx on public.bookings(vehicle_id);
create index bookings_lead_idx on public.bookings(lead_id);

alter table public.leads
  add constraint leads_booking_fk foreign key (booking_id) references public.bookings(id) on delete set null;

create table public.booking_complimentary (
  id         uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  title      text not null,
  sort_order int not null default 0
);
create index booking_complimentary_b_idx on public.booking_complimentary(booking_id);

create table public.itinerary_items (
  id                   uuid primary key default gen_random_uuid(),
  booking_id           uuid not null references public.bookings(id) on delete cascade,
  day_number           int not null default 1 check (day_number > 0),
  sort_order           int not null default 0,
  item_date            date,
  start_time           time,
  place_id             uuid references public.places(id) on delete set null,
  title                text not null,
  description          text,
  location_text        text,
  is_done              boolean not null default false,
  done_at              timestamptz,
  updated_by_type      public.updater_type,
  updated_by_worker_id uuid references public.workers(id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index itinerary_items_b_idx on public.itinerary_items(booking_id, day_number, sort_order);

create table public.itinerary_change_requests (
  id         uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  item_id    uuid references public.itinerary_items(id) on delete set null,
  message    text not null,
  guest_name text,
  status     public.change_request_status not null default 'open',
  handled_by uuid references public.workers(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index change_requests_b_idx on public.itinerary_change_requests(booking_id, status);

-- Stage 6 data. Do not store passport or ID numbers here.
create table public.confirmation_details (
  id               uuid primary key default gen_random_uuid(),
  booking_id       uuid not null unique references public.bookings(id) on delete cascade,
  arrival_date     date,
  arrival_time     time,
  flight_number    text,
  pickup_point     text,
  first_hotel      text,
  last_drop_point  text,
  departure_date   date,
  departure_time   time,
  departure_flight text,
  passenger_names  text[] not null default '{}',
  special_requests text,
  collected_by     uuid references public.workers(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.payments (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null references public.bookings(id) on delete cascade,
  type         public.payment_type not null default 'other',
  amount       numeric(12,2) not null check (amount > 0),
  currency     text not null default 'USD',
  method       public.payment_method not null default 'cash',
  received_by  text,
  received_at  timestamptz not null default now(),
  recorded_by  uuid references public.workers(id) on delete set null default auth.uid(),
  confirmed_by uuid references public.workers(id) on delete set null,
  confirmed_at timestamptz,
  note         text,
  created_at   timestamptz not null default now()
);
create index payments_booking_idx on public.payments(booking_id);
create index payments_unconfirmed_idx on public.payments(confirmed_by) where confirmed_by is null;

-- Files linked to a case (PDFs, photos, documents). Keys point into Backblaze B2.
create table public.case_files (
  id           uuid primary key default gen_random_uuid(),
  lead_id      uuid references public.leads(id) on delete cascade,
  booking_id   uuid references public.bookings(id) on delete cascade,
  kind         text not null default 'document' check (kind in ('quotation_pdf', 'agreement_pdf', 'photo', 'document')),
  file_key     text not null,
  file_name    text not null,
  content_type text,
  size_bytes   bigint,
  uploaded_by  uuid references public.workers(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  check (lead_id is not null or booking_id is not null)
);
create index case_files_lead_idx on public.case_files(lead_id, created_at desc);

-- ---------------------------------------------------------------------
-- 9. Group F. System
-- ---------------------------------------------------------------------
create table public.reminder_rules (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  anchor            public.reminder_anchor not null,
  days_offset       int not null,             -- -2 = 2 days before, +2 = 2 days after
  target_role_ids   uuid[] not null default '{}',
  include_driver    boolean not null default false,
  target_case_owner boolean not null default false,
  message           text not null,            -- staff message, with placeholders
  guest_message     text,                     -- pre-filled WhatsApp text for the guest
  is_active         boolean not null default true,
  sort_order        int not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.reminders (
  id               uuid primary key default gen_random_uuid(),
  rule_id          uuid not null references public.reminder_rules(id) on delete cascade,
  lead_id          uuid references public.leads(id) on delete cascade,
  booking_id       uuid references public.bookings(id) on delete cascade,
  due_date         date not null,
  target_worker_id uuid references public.workers(id) on delete cascade,
  target_role_id   uuid references public.roles(id) on delete cascade,
  message          text not null,
  whatsapp_to      text,
  whatsapp_text    text,
  status           public.reminder_status not null default 'pending',
  snoozed_until    date,
  completed_by     uuid references public.workers(id) on delete set null,
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),
  check (target_worker_id is not null or target_role_id is not null),
  check (lead_id is not null or booking_id is not null)
);
-- A reminder is never created twice (safe to run the job twice).
create unique index reminders_no_dupes on public.reminders(
  rule_id, coalesce(booking_id, lead_id), due_date, coalesce(target_worker_id, target_role_id)
);
create index reminders_target_idx on public.reminders(status, due_date);

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  worker_id  uuid not null references public.workers(id) on delete cascade,
  title      text not null,
  body       text,
  link       text,
  is_read    boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_worker_idx on public.notifications(worker_id, is_read, created_at desc);

create table public.audit_log (
  id              bigint generated always as identity primary key,
  actor_worker_id uuid,
  action          text not null,
  table_name      text not null,
  record_id       text,
  changes         jsonb,
  created_at      timestamptz not null default now()
);
create index audit_log_created_idx on public.audit_log(created_at desc);
create index audit_log_table_idx on public.audit_log(table_name, record_id);

-- ---------------------------------------------------------------------
-- 10. Internal helpers: timeline, notifications, stage owner
-- ---------------------------------------------------------------------
create or replace function public.stage_owner_role(p_stage public.lead_stage)
returns uuid language sql stable security definer set search_path = public as $$
  select r.id from roles r
  where r.key = (select value ->> p_stage::text from settings where key = 'stage_owner_roles');
$$;

create or replace function public.log_lead_event(
  p_lead_id   uuid,
  p_type      text,
  p_title     text,
  p_body      text default null,
  p_actor     public.actor_type default 'worker',
  p_data      jsonb default '{}'::jsonb,
  p_from_role uuid default null,
  p_to_role   uuid default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
begin
  insert into lead_events(lead_id, event_type, title, body, actor_type, actor_worker_id, from_role_id, to_role_id, data)
  values (
    p_lead_id, p_type, p_title, nullif(trim(coalesce(p_body, '')), ''), p_actor,
    case when p_actor = 'worker' then auth.uid() end,
    p_from_role, p_to_role, coalesce(p_data, '{}'::jsonb)
  )
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.notify_worker(p_worker_id uuid, p_title text, p_body text, p_link text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_worker_id is null or p_worker_id = auth.uid() then
    return;
  end if;
  insert into notifications(worker_id, title, body, link)
  select w.id, p_title, p_body, p_link from workers w where w.id = p_worker_id and w.is_active;
end $$;

create or replace function public.notify_role(p_role_id uuid, p_title text, p_body text, p_link text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_role_id is null then
    return;
  end if;
  insert into notifications(worker_id, title, body, link)
  select w.id, p_title, p_body, p_link
  from workers w
  where w.role_id = p_role_id and w.is_active and w.id is distinct from auth.uid();
end $$;

create or replace function public.notify_role_key(p_role_key text, p_title text, p_body text, p_link text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform notify_role((select id from roles where key = p_role_key), p_title, p_body, p_link);
end $$;

create or replace function public.notify_lead_owner(p_lead_id uuid, p_title text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_lead leads;
begin
  select * into v_lead from leads where id = p_lead_id;
  if not found then
    return;
  end if;
  if v_lead.owner_worker_id is not null then
    perform notify_worker(v_lead.owner_worker_id, p_title, p_body, '/cases/' || p_lead_id);
  else
    perform notify_role(v_lead.owner_role_id, p_title, p_body, '/cases/' || p_lead_id);
  end if;
end $$;

-- Changes the stage, sets the default owner for the stage, writes the timeline.
create or replace function public._apply_stage(
  p_lead_id uuid,
  p_stage   public.lead_stage,
  p_note    text default null,
  p_reason  text default null,
  p_actor   public.actor_type default 'worker'
) returns public.leads language plpgsql security definer set search_path = public as $$
declare
  v_old   leads;
  v_lead  leads;
  v_role  uuid;
  v_type  text;
  v_title text;
begin
  select * into v_old from leads where id = p_lead_id for update;
  if not found then
    raise exception 'Case not found' using errcode = 'P0002';
  end if;
  if v_old.stage = p_stage then
    return v_old;
  end if;

  v_role := stage_owner_role(p_stage);

  perform set_config('app.via_fn', 'on', true);
  update leads set
    stage           = p_stage,
    lost_reason     = case when p_stage in ('lost', 'cancelled') then p_reason else lost_reason end,
    owner_role_id   = coalesce(v_role, owner_role_id),
    owner_worker_id = case when v_role is null or v_role = owner_role_id then owner_worker_id else null end,
    owner_due_date  = case when v_role is null or v_role = owner_role_id then owner_due_date else null end
  where id = p_lead_id
  returning * into v_lead;
  perform set_config('app.via_fn', 'off', true);

  v_type := case
    when p_stage in ('lost', 'cancelled') then 'lost'
    when v_old.stage in ('lost', 'cancelled') then 'reopened'
    when p_stage = 'all_done' then 'all_done'
    else 'stage_changed'
  end;
  v_title := case v_type
    when 'lost'     then 'Marked ' || stage_label(p_stage)
    when 'reopened' then 'Reopened at ' || stage_label(p_stage)
    when 'all_done' then 'All done. Case closed'
    else 'Stage changed to ' || stage_label(p_stage)
  end;

  perform log_lead_event(
    p_lead_id, v_type, v_title,
    concat_ws(E'\n', nullif(trim(coalesce(p_reason, '')), ''), nullif(trim(coalesce(p_note, '')), '')),
    p_actor,
    jsonb_build_object('from', v_old.stage, 'to', p_stage),
    v_old.owner_role_id,
    case when v_lead.owner_role_id is distinct from v_old.owner_role_id then v_lead.owner_role_id end
  );

  if v_lead.owner_role_id is distinct from v_old.owner_role_id then
    perform notify_role(v_lead.owner_role_id, v_lead.code || ': ' || stage_label(p_stage), 'A case moved to your queue.', '/cases/' || p_lead_id);
  end if;

  return v_lead;
end $$;

-- ---------------------------------------------------------------------
-- 11. Triggers
-- ---------------------------------------------------------------------

-- Workers: nobody edits their own role, username or active flag.
create or replace function public.workers_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.id = auth.uid() and (
         new.role_id   is distinct from old.role_id
      or new.username  is distinct from old.username
      or new.is_active is distinct from old.is_active
    ) then
      raise exception 'You cannot change your own role, username or active flag' using errcode = '42501';
    end if;
    if new.id <> auth.uid() and not has_permission('workers.manage') then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    if new.id = auth.uid() and new.must_change_password and not old.must_change_password then
      new.must_change_password := false;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger workers_guard before update on public.workers
  for each row execute function public.workers_guard();

-- Leads: code, default owner, created event.
create or replace function public.leads_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_yymm text := to_char(now() at time zone 'Asia/Colombo', 'YYMM');
begin
  if new.code is null then
    new.code := 'L-' || v_yymm || '-' || lpad(next_counter('lead:' || v_yymm)::text, 3, '0');
  end if;
  if new.owner_role_id is null then
    new.owner_role_id := stage_owner_role(new.stage);
  end if;
  if new.created_by is null and exists (select 1 from workers where id = auth.uid()) then
    new.created_by := auth.uid();
  end if;
  new.stage_changed_at := now();
  return new;
end $$;
create trigger leads_before_insert before insert on public.leads
  for each row execute function public.leads_before_insert();

create or replace function public.leads_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_c customers;
begin
  select * into v_c from customers where id = new.customer_id;
  perform log_lead_event(
    new.id, 'entry_created',
    'New entry created' || coalesce(' from ' || nullif(v_c.source, ''), '') || coalesce(', WhatsApp ' || nullif(v_c.whatsapp, ''), ''),
    new.first_message,
    case when auth.uid() is null then 'system'::actor_type else 'worker'::actor_type end,
    jsonb_build_object('customer_id', new.customer_id)
  );
  if new.owner_role_id is not null then
    perform notify_role(new.owner_role_id, 'New entry ' || new.code, v_c.full_name || coalesce(': ' || new.trip_summary, ''), '/cases/' || new.id);
  end if;
  return new;
end $$;
create trigger leads_after_insert after insert on public.leads
  for each row execute function public.leads_after_insert();

-- Leads: stage and owner only change through move_lead_stage() / handoff_lead().
create or replace function public.leads_before_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and coalesce(current_setting('app.via_fn', true), 'off') <> 'on' then
    if new.stage is distinct from old.stage then
      raise exception 'Use move_lead_stage() to change the stage' using errcode = '42501';
    end if;
    if new.owner_role_id is distinct from old.owner_role_id or new.owner_worker_id is distinct from old.owner_worker_id then
      raise exception 'Use handoff_lead() to change the owner' using errcode = '42501';
    end if;
    if new.code is distinct from old.code then
      raise exception 'The case code cannot be changed' using errcode = '42501';
    end if;
  end if;
  if new.stage is distinct from old.stage then
    new.stage_changed_at := now();
    new.previous_stage   := old.stage;
    new.closed_at        := case when new.stage in ('all_done', 'lost', 'cancelled') then now() else null end;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger leads_before_update before update on public.leads
  for each row execute function public.leads_before_update();

-- Lead events: remember the stage at the time.
create or replace function public.lead_events_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.stage is null then
    select stage into new.stage from leads where id = new.lead_id;
  end if;
  return new;
end $$;
create trigger lead_events_before_insert before insert on public.lead_events
  for each row execute function public.lead_events_before_insert();

-- Vehicles: plate number in uppercase.
create or replace function public.vehicles_normalise()
returns trigger language plpgsql set search_path = public as $$
begin
  new.plate_number := upper(regexp_replace(trim(new.plate_number), '\s+', ' ', 'g'));
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end $$;
create trigger vehicles_normalise before insert or update on public.vehicles
  for each row execute function public.vehicles_normalise();

-- Quotations: version number, defaults.
create or replace function public.quotations_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_lead leads;
begin
  select * into v_lead from leads where id = new.lead_id;
  if new.version is null then
    select coalesce(max(version), 0) + 1 into new.version from quotations where lead_id = new.lead_id;
  end if;
  new.brand := coalesce(new.brand, v_lead.brand);
  new.terms_id := coalesce(new.terms_id, (select id from agreement_terms where is_current limit 1));
  if new.vehicle_id is not null and new.vehicle_type_id is null then
    select vehicle_type_id into new.vehicle_type_id from vehicles where id = new.vehicle_id;
  end if;
  return new;
end $$;
create trigger quotations_before_insert before insert on public.quotations
  for each row execute function public.quotations_before_insert();

-- Bookings: guard cancel permission, write the timeline.
create or replace function public.bookings_before_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
     and new.status = 'cancelled' and old.status <> 'cancelled'
     and not has_permission('bookings.cancel') then
    raise exception 'You are not allowed to cancel bookings' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger bookings_before_update before update on public.bookings
  for each row execute function public.bookings_before_update();

create or replace function public.bookings_after_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_actor actor_type := case when auth.uid() is null then 'system'::actor_type else 'worker'::actor_type end;
  v_driver text;
  v_vehicle text;
  v_worker uuid;
begin
  if new.status is distinct from old.status then
    perform log_lead_event(new.lead_id, 'booking_status',
      'Tour ' || new.tour_number || ' is now ' || new.status::text,
      case when new.status = 'cancelled' then new.cancel_reason end,
      v_actor, jsonb_build_object('booking_id', new.id, 'from', old.status, 'to', new.status));
  end if;

  if new.driver_id is distinct from old.driver_id or new.vehicle_id is distinct from old.vehicle_id then
    select full_name, worker_id into v_driver, v_worker from drivers where id = new.driver_id;
    select model || ' (' || plate_number || ')' into v_vehicle from vehicles where id = new.vehicle_id;
    perform log_lead_event(new.lead_id,
      case when old.driver_id is null and old.vehicle_id is null then 'driver_assigned' else 'driver_changed' end,
      'Driver ' || coalesce(v_driver, 'not set') || ', vehicle ' || coalesce(v_vehicle, 'not set'),
      null, v_actor,
      jsonb_build_object('booking_id', new.id, 'driver_id', new.driver_id, 'vehicle_id', new.vehicle_id));
    if v_worker is not null and new.driver_id is distinct from old.driver_id then
      perform notify_worker(v_worker, 'New tour ' || new.tour_number,
        'You are assigned from ' || to_char(new.tour_start, 'DD Mon') || ' to ' || to_char(new.tour_end, 'DD Mon YYYY') || '.',
        '/tours/' || new.id);
    end if;
  end if;

  if new.agreement_sent_at is not null and old.agreement_sent_at is null then
    perform log_lead_event(new.lead_id, 'pdf_sent',
      'Agreement PDF and tracking link sent on WhatsApp', null, v_actor,
      jsonb_build_object('booking_id', new.id, 'tracking_token', new.tracking_token));
  end if;
  return new;
end $$;
create trigger bookings_after_update after update on public.bookings
  for each row execute function public.bookings_after_update();

-- Confirmation details: timeline + collected_by.
create or replace function public.confirmation_before_update()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if auth.uid() is not null then
    new.collected_by := auth.uid();
  end if;
  return new;
end $$;
create trigger confirmation_before_update before update on public.confirmation_details
  for each row execute function public.confirmation_before_update();

create or replace function public.confirmation_after_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_lead uuid;
begin
  select lead_id into v_lead from bookings where id = new.booking_id;
  perform log_lead_event(v_lead, 'confirmation_saved', 'Confirmation details saved',
    concat_ws(' · ',
      case when new.flight_number is not null then 'Flight ' || new.flight_number end,
      case when new.arrival_date is not null then 'Arrives ' || to_char(new.arrival_date, 'DD Mon') || coalesce(' ' || to_char(new.arrival_time, 'HH24:MI'), '') end,
      case when new.pickup_point is not null then 'Pickup ' || new.pickup_point end),
    'worker', jsonb_build_object('booking_id', new.booking_id));
  return new;
end $$;
create trigger confirmation_after_update after update on public.confirmation_details
  for each row execute function public.confirmation_after_update();

-- Itinerary items: who changed it + timeline.
create or replace function public.itinerary_items_before()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    if new.is_done and not old.is_done then
      new.done_at := now();
    elsif not new.is_done then
      new.done_at := null;
    end if;
  end if;
  if auth.uid() is not null then
    new.updated_by_type := coalesce(new.updated_by_type, 'worker');
    new.updated_by_worker_id := auth.uid();
  end if;
  return new;
end $$;
create trigger itinerary_items_before before insert or update on public.itinerary_items
  for each row execute function public.itinerary_items_before();

create or replace function public.itinerary_items_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_lead uuid;
  v_actor actor_type := case when auth.uid() is null then 'system'::actor_type else 'worker'::actor_type end;
begin
  if coalesce(current_setting('app.bulk', true), 'off') = 'on' then
    return coalesce(new, old);
  end if;
  select lead_id into v_lead from bookings where id = coalesce(new.booking_id, old.booking_id);
  if v_lead is null then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    perform log_lead_event(v_lead, 'itinerary_changed', 'Stop added: Day ' || new.day_number || ', ' || new.title, null, v_actor, jsonb_build_object('item_id', new.id));
  elsif tg_op = 'DELETE' then
    perform log_lead_event(v_lead, 'itinerary_changed', 'Stop removed: Day ' || old.day_number || ', ' || old.title, null, v_actor, jsonb_build_object('item_id', old.id));
  elsif new.is_done is distinct from old.is_done then
    perform log_lead_event(v_lead, 'stop_done',
      case when new.is_done then 'Stop done: ' else 'Stop reopened: ' end || new.title, null, v_actor, jsonb_build_object('item_id', new.id));
  elsif (new.title, new.day_number, new.sort_order, new.start_time, new.description, new.place_id, new.item_date)
        is distinct from (old.title, old.day_number, old.sort_order, old.start_time, old.description, old.place_id, old.item_date) then
    perform log_lead_event(v_lead, 'itinerary_changed', 'Stop updated: Day ' || new.day_number || ', ' || new.title, null, v_actor, jsonb_build_object('item_id', new.id));
  end if;
  return coalesce(new, old);
end $$;
create trigger itinerary_items_after after insert or update or delete on public.itinerary_items
  for each row execute function public.itinerary_items_after();

-- Payments: timeline + notify accountants.
create or replace function public.payments_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_b bookings;
  v_label text;
begin
  select * into v_b from bookings where id = new.booking_id;
  v_label := case new.type when 'first_50' then 'first 50%' when 'final_50' then 'final 50%' else 'other' end;
  if tg_op = 'INSERT' then
    perform log_lead_event(v_b.lead_id, 'payment_recorded',
      'Payment recorded: ' || new.currency || ' ' || to_char(new.amount, 'FM999G999G990D00') || ' (' || v_label || ', ' || replace(new.method::text, '_', ' ') || ')',
      new.note, case when auth.uid() is null then 'system'::actor_type else 'worker'::actor_type end,
      jsonb_build_object('payment_id', new.id, 'booking_id', new.booking_id));
    perform notify_role_key('accountant', 'Payment to confirm: ' || v_b.tour_number,
      new.currency || ' ' || new.amount || ' (' || v_label || ')', '/payments');
  elsif new.confirmed_by is not null and old.confirmed_by is null then
    perform log_lead_event(v_b.lead_id, 'payment_confirmed',
      'Payment confirmed: ' || new.currency || ' ' || to_char(new.amount, 'FM999G999G990D00') || ' (' || v_label || ')',
      null, 'worker', jsonb_build_object('payment_id', new.id, 'booking_id', new.booking_id));
  end if;
  return new;
end $$;
create trigger payments_after after insert or update on public.payments
  for each row execute function public.payments_after();

-- Payments: only payments.confirm can set the confirmation.
create or replace function public.payments_before_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.confirmed_by is distinct from old.confirmed_by then
    if not has_permission('payments.confirm') then
      raise exception 'You are not allowed to confirm payments' using errcode = '42501';
    end if;
    if new.confirmed_by is not null then
      new.confirmed_by := auth.uid();
      new.confirmed_at := now();
    else
      new.confirmed_at := null;
    end if;
  end if;
  if auth.uid() is not null and old.confirmed_by is not null and new.confirmed_by is not null
     and (new.amount, new.currency, new.type) is distinct from (old.amount, old.currency, old.type) then
    raise exception 'A confirmed payment cannot be edited' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger payments_before_update before update on public.payments
  for each row execute function public.payments_before_update();

-- Case files: timeline.
create or replace function public.case_files_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_lead uuid := new.lead_id;
begin
  if v_lead is null then
    select lead_id into v_lead from bookings where id = new.booking_id;
  end if;
  if v_lead is not null then
    perform log_lead_event(v_lead,
      case new.kind when 'quotation_pdf' then 'pdf_generated' when 'agreement_pdf' then 'pdf_generated' else 'file_uploaded' end,
      case new.kind when 'quotation_pdf' then 'Quotation PDF generated' when 'agreement_pdf' then 'Agreement PDF generated' else 'File uploaded: ' || new.file_name end,
      null, case when auth.uid() is null then 'system'::actor_type else 'worker'::actor_type end,
      jsonb_build_object('file_id', new.id, 'file_key', new.file_key));
  end if;
  return new;
end $$;
create trigger case_files_after_insert after insert on public.case_files
  for each row execute function public.case_files_after_insert();

-- updated_at triggers
create trigger customers_updated before update on public.customers for each row execute function public.set_updated_at();
create trigger message_templates_updated before update on public.message_templates for each row execute function public.set_updated_at();
create trigger places_updated before update on public.places for each row execute function public.set_updated_at();
create trigger itinerary_templates_updated before update on public.itinerary_templates for each row execute function public.set_updated_at();
create trigger drivers_updated before update on public.drivers for each row execute function public.set_updated_at();
create trigger quotations_updated before update on public.quotations for each row execute function public.set_updated_at();
create trigger reminder_rules_updated before update on public.reminder_rules for each row execute function public.set_updated_at();
create trigger settings_updated before update on public.settings for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 12. Audit log (who changed what)
-- ---------------------------------------------------------------------
create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_changes jsonb;
  v_row jsonb;
begin
  if tg_op = 'INSERT' then
    v_new := to_jsonb(new);
    v_changes := jsonb_build_object('new', v_new);
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    select jsonb_object_agg(e.key, jsonb_build_object('old', v_old -> e.key, 'new', e.value))
      into v_changes
      from jsonb_each(v_new) e
      where (v_old -> e.key) is distinct from e.value
        and e.key not in ('updated_at', 'last_login_at', 'view_count', 'first_viewed_at', 'last_viewed_at', 'stage_changed_at');
    if v_changes is null then
      return new;
    end if;
  else
    v_old := to_jsonb(old);
    v_changes := jsonb_build_object('old', v_old);
  end if;
  v_row := coalesce(v_new, v_old);
  insert into audit_log(actor_worker_id, action, table_name, record_id, changes)
  values (
    auth.uid(), lower(tg_op), tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'key', (v_row ->> 'role_id') || ':' || (v_row ->> 'permission'), (v_row ->> 'vehicle_id') || ':' || (v_row ->> 'driver_id')),
    v_changes
  );
  return coalesce(new, old);
end $$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'roles', 'role_permissions', 'workers', 'customers', 'leads', 'places', 'itinerary_templates',
    'vehicle_types', 'vehicles', 'drivers', 'vehicle_drivers', 'driver_invites', 'agreement_terms',
    'message_templates', 'quotations', 'bookings', 'confirmation_details', 'payments',
    'reminder_rules', 'settings'
  ] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_trigger()', t || '_audit', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 13. Staff functions (called with supabase.rpc)
-- ---------------------------------------------------------------------

-- Worker session helpers
create or replace function public.touch_last_login()
returns void language plpgsql security definer set search_path = public as $$
begin
  update workers set last_login_at = now() where id = auth.uid();
end $$;

create or replace function public.mark_password_changed()
returns void language plpgsql security definer set search_path = public as $$
begin
  update workers set must_change_password = false where id = auth.uid();
end $$;

create or replace function public.update_my_profile(p_full_name text, p_phone text, p_email text, p_photo_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  update workers set
    full_name = coalesce(nullif(trim(p_full_name), ''), full_name),
    phone     = nullif(trim(coalesce(p_phone, '')), ''),
    email     = nullif(trim(coalesce(p_email, '')), ''),
    photo_key = coalesce(p_photo_key, photo_key)
  where id = auth.uid();
end $$;

-- Move a case to a stage (default owner for the stage is applied).
create or replace function public.move_lead_stage(
  p_lead_id uuid, p_stage public.lead_stage, p_note text default null, p_reason text default null
) returns public.leads language plpgsql security definer set search_path = public as $$
begin
  if not has_permission('leads.move_stage') then
    raise exception 'You are not allowed to move cases' using errcode = '42501';
  end if;
  if p_stage in ('lost', 'cancelled') and coalesce(trim(p_reason), '') = '' then
    raise exception 'Please give a reason' using errcode = '22023';
  end if;
  return _apply_stage(p_lead_id, p_stage, p_note, p_reason, 'worker');
end $$;

-- "Move to role": hand the case to another role (and optionally a worker).
create or replace function public.handoff_lead(
  p_lead_id      uuid,
  p_to_role_id   uuid,
  p_to_worker_id uuid default null,
  p_note         text default null,
  p_due_date     date default null
) returns public.leads language plpgsql security definer set search_path = public as $$
declare
  v_old  leads;
  v_lead leads;
  v_role roles;
  v_worker workers;
  v_title text;
begin
  if not has_permission('leads.handoff') then
    raise exception 'You are not allowed to move cases to another role' using errcode = '42501';
  end if;
  select * into v_old from leads where id = p_lead_id for update;
  if not found then
    raise exception 'Case not found' using errcode = 'P0002';
  end if;
  select * into v_role from roles where id = p_to_role_id;
  if not found then
    raise exception 'Role not found' using errcode = 'P0002';
  end if;
  if p_to_worker_id is not null then
    select * into v_worker from workers where id = p_to_worker_id and is_active;
    if not found or v_worker.role_id <> p_to_role_id then
      raise exception 'That worker is not active in the chosen role' using errcode = '22023';
    end if;
  end if;

  perform set_config('app.via_fn', 'on', true);
  update leads set owner_role_id = p_to_role_id, owner_worker_id = p_to_worker_id, owner_due_date = p_due_date
  where id = p_lead_id returning * into v_lead;
  perform set_config('app.via_fn', 'off', true);

  v_title := 'Moved to ' || v_role.name || coalesce(' (' || v_worker.full_name || ')', '');
  perform log_lead_event(p_lead_id, 'handoff', v_title,
    concat_ws(E'\n', nullif(trim(coalesce(p_note, '')), ''), case when p_due_date is not null then 'Due ' || to_char(p_due_date, 'DD Mon YYYY') end),
    'worker',
    jsonb_build_object('from_worker_id', v_old.owner_worker_id, 'to_worker_id', p_to_worker_id, 'due_date', p_due_date),
    v_old.owner_role_id, p_to_role_id);

  if p_to_worker_id is not null then
    perform notify_worker(p_to_worker_id, v_lead.code || ' moved to you', coalesce(p_note, 'Open the case to see what is needed.'), '/cases/' || p_lead_id);
  else
    perform notify_role(p_to_role_id, v_lead.code || ' moved to ' || v_role.name, coalesce(p_note, 'Open the case to see what is needed.'), '/cases/' || p_lead_id);
  end if;
  return v_lead;
end $$;

-- Quotation JSON (used by the link page, the PDF and staff preview).
create or replace function public._quotation_json(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', q.id,
    'lead_id', q.lead_id,
    'code', l.code,
    'number', replace(l.code, 'L-', 'Q-'),
    'version', q.version,
    'status', case when q.status in ('sent', 'viewed') and q.link_expires_at < now() then 'expired' else q.status::text end,
    'brand', q.brand,
    'guest_name', c.full_name,
    'guest_country', c.country,
    'greeting_text', q.greeting_text,
    'tour_start', q.tour_start,
    'tour_end', q.tour_end,
    'passengers', q.passengers,
    'total_price', q.total_price,
    'currency', q.currency,
    'complimentary', to_jsonb(q.complimentary),
    'link_expires_at', q.link_expires_at,
    'sent_at', q.sent_at,
    'accepted_at', q.accepted_at,
    'accepted_name', q.accepted_name,
    'created_at', q.created_at,
    'public_token', q.public_token,
    'superseded_token', case when q.status = 'superseded' then (
        select q2.public_token from quotations q2
        where q2.lead_id = q.lead_id and q2.status not in ('draft', 'superseded')
        order by q2.version desc limit 1) end,
    'vehicle', (
      select case when v.id is null and vt.id is null then null else jsonb_build_object(
        'type_name', vt.name, 'seat_capacity', vt.seat_capacity, 'animation_key', vt.animation_key,
        'type_image_key', vt.image_key, 'model', v.model, 'colour', v.colour, 'seats', coalesce(v.seats, vt.seat_capacity),
        'year', v.year, 'photo_key', v.photo_key) end
      from (select q.vehicle_id as vid, q.vehicle_type_id as vtid) x
      left join vehicles v on v.id = x.vid
      left join vehicle_types vt on vt.id = coalesce(x.vtid, v.vehicle_type_id)),
    'driver', (
      select jsonb_build_object('full_name', d.full_name, 'photo_key', d.photo_key,
        'sltda_license_no', d.sltda_license_no, 'languages', to_jsonb(d.languages))
      from drivers d where d.id = q.driver_id),
    'terms', (
      select jsonb_build_object('version', t.version, 'price_includes', to_jsonb(t.price_includes),
        'price_excludes', to_jsonb(t.price_excludes), 'payment_terms', to_jsonb(t.payment_terms))
      from agreement_terms t
      where t.id = coalesce(q.terms_id, (select id from agreement_terms where is_current limit 1))),
    'stops', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day_number', s.day_number, 'sort_order', s.sort_order, 'place_id', p.id,
        'title', coalesce(p.name, s.custom_title), 'description', p.description,
        'district', p.district, 'category', p.category, 'lat', p.lat, 'lng', p.lng,
        'photo_key', p.photo_key, 'note', s.note, 'start_time', s.start_time)
        order by s.day_number, s.sort_order)
      from quotation_stops s left join places p on p.id = s.place_id
      where s.quotation_id = q.id), '[]'::jsonb),
    'company', (select value -> q.brand::text from settings where key = 'brands')
  )
  from quotations q
  join leads l on l.id = q.lead_id
  join customers c on c.id = l.customer_id
  where q.id = p_id;
$$;

create or replace function public.get_quotation_doc(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not has_permission('quotations.view') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return _quotation_json(p_id);
end $$;

-- Create link: mark sent, set expiry, supersede older versions, move stage.
create or replace function public.send_quotation(p_quotation_id uuid)
returns public.quotations language plpgsql security definer set search_path = public as $$
declare
  v_q    quotations;
  v_lead leads;
  v_days int := coalesce((setting('quotation_link_days'))::text::int, 14);
begin
  if not has_permission('quotations.send') then
    raise exception 'You are not allowed to send quotations' using errcode = '42501';
  end if;
  select * into v_q from quotations where id = p_quotation_id for update;
  if not found then
    raise exception 'Quotation not found' using errcode = 'P0002';
  end if;
  if v_q.status not in ('draft', 'sent', 'viewed', 'expired') then
    raise exception 'This quotation is %', v_q.status using errcode = '22023';
  end if;
  if v_q.total_price is null or v_q.tour_start is null or v_q.tour_end is null then
    raise exception 'Dates and total price are required' using errcode = '22023';
  end if;

  update quotations set
    status = case when status = 'viewed' then 'viewed'::quotation_status else 'sent'::quotation_status end,
    sent_at = coalesce(sent_at, now()),
    link_expires_at = greatest(coalesce(link_expires_at, now()), now() + make_interval(days => v_days))
  where id = p_quotation_id returning * into v_q;

  update quotations set status = 'superseded', superseded_by = v_q.id
  where lead_id = v_q.lead_id and id <> v_q.id and version < v_q.version and status in ('draft', 'sent', 'viewed', 'expired');

  perform log_lead_event(v_q.lead_id, 'quotation_sent',
    'Quotation v' || v_q.version || ' sent' || case when v_q.version > 1 then ' (revised)' else '' end,
    coalesce(v_q.currency || ' ' || to_char(v_q.total_price, 'FM999G999G990D00'), ''),
    'worker', jsonb_build_object('quotation_id', v_q.id, 'version', v_q.version, 'token', v_q.public_token));

  select * into v_lead from leads where id = v_q.lead_id;
  if v_lead.stage in ('new_entry', 'greetings_itinerary', 'inquiry') then
    perform _apply_stage(v_q.lead_id, 'quotation', null, null, 'worker');
  end if;
  return v_q;
end $$;

create or replace function public.expire_quotation(p_quotation_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_q quotations;
begin
  if not has_permission('quotations.send') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update quotations set status = 'expired', link_expires_at = now()
  where id = p_quotation_id and status in ('sent', 'viewed')
  returning * into v_q;
  if found then
    perform log_lead_event(v_q.lead_id, 'quotation_expired', 'Quotation v' || v_q.version || ' link expired by staff', null, 'worker', jsonb_build_object('quotation_id', v_q.id));
  end if;
end $$;

-- Booking JSON (agreement PDF, tracking page, driver tour page).
create or replace function public._booking_json(p_id uuid, p_include_price boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', b.id,
    'lead_id', b.lead_id,
    'tour_number', b.tour_number,
    'status', b.status,
    'brand', b.brand,
    'code', l.code,
    'quotation_version', q.version,
    'guest_name', c.full_name,
    'guest_whatsapp', c.whatsapp,
    'guest_country', c.country,
    'tour_start', b.tour_start,
    'tour_end', b.tour_end,
    'passengers', b.passengers,
    'total_price', case when p_include_price then b.total_price end,
    'currency', b.currency,
    'greeting_text', q.greeting_text,
    'tracking_token', b.tracking_token,
    'created_at', b.created_at,
    'vehicle', (
      select case when v.id is null and vt.id is null then null else jsonb_build_object(
        'type_name', vt.name, 'animation_key', coalesce(vt.animation_key, 'car'), 'type_image_key', vt.image_key,
        'model', coalesce(v.model, b.vehicle_model), 'colour', v.colour, 'plate_number', v.plate_number,
        'seats', coalesce(v.seats, vt.seat_capacity), 'photo_key', v.photo_key) end
      from (select b.vehicle_id as vid, b.vehicle_type_id as vtid) x
      left join vehicles v on v.id = x.vid
      left join vehicle_types vt on vt.id = coalesce(v.vehicle_type_id, x.vtid)),
    'driver', (
      select jsonb_build_object('full_name', d.full_name, 'photo_key', d.photo_key, 'phone', d.phone,
        'whatsapp', d.whatsapp, 'sltda_license_no', d.sltda_license_no, 'languages', to_jsonb(d.languages))
      from drivers d where d.id = b.driver_id),
    'confirmation', (
      select jsonb_build_object('arrival_date', cd.arrival_date, 'arrival_time', cd.arrival_time,
        'flight_number', cd.flight_number, 'pickup_point', cd.pickup_point, 'first_hotel', cd.first_hotel,
        'last_drop_point', cd.last_drop_point, 'departure_date', cd.departure_date, 'departure_time', cd.departure_time,
        'departure_flight', cd.departure_flight, 'passenger_names', to_jsonb(cd.passenger_names),
        'special_requests', cd.special_requests)
      from confirmation_details cd where cd.booking_id = b.id),
    'terms', (
      select jsonb_build_object('version', t.version, 'price_includes', to_jsonb(t.price_includes),
        'price_excludes', to_jsonb(t.price_excludes), 'payment_terms', to_jsonb(t.payment_terms))
      from agreement_terms t where t.id = b.terms_id),
    'complimentary', coalesce((select jsonb_agg(bc.title order by bc.sort_order) from booking_complimentary bc where bc.booking_id = b.id), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'day_number', i.day_number, 'sort_order', i.sort_order, 'item_date', i.item_date,
        'start_time', i.start_time, 'place_id', i.place_id, 'title', i.title, 'description', i.description,
        'location_text', coalesce(i.location_text, p.district), 'lat', p.lat, 'lng', p.lng,
        'photo_key', p.photo_key, 'category', p.category, 'is_done', i.is_done, 'done_at', i.done_at)
        order by i.day_number, i.sort_order)
      from itinerary_items i left join places p on p.id = i.place_id
      where i.booking_id = b.id), '[]'::jsonb),
    'company', (select value -> b.brand::text from settings where key = 'brands')
  )
  from bookings b
  join leads l on l.id = b.lead_id
  join customers c on c.id = b.customer_id
  left join quotations q on q.id = b.quotation_id
  where b.id = p_id;
$$;

create or replace function public.get_booking_doc(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not has_permission('bookings.view') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return _booking_json(p_id, has_permission('price.view'));
end $$;

-- Staff confirm: create the booking and tour number from a quotation.
create or replace function public.confirm_booking(p_quotation_id uuid, p_note text default null)
returns public.bookings language plpgsql security definer set search_path = public as $$
declare
  v_q      quotations;
  v_lead   leads;
  v_b      bookings;
  v_prefix text;
  v_start  int := coalesce((setting('tour_number') ->> 'start')::int, 1001);
  v_yy     text := to_char(now() at time zone 'Asia/Colombo', 'YY');
  v_number text;
  v_model  text;
begin
  if not has_permission('bookings.edit') then
    raise exception 'You are not allowed to confirm bookings' using errcode = '42501';
  end if;
  select * into v_q from quotations where id = p_quotation_id for update;
  if not found then
    raise exception 'Quotation not found' using errcode = 'P0002';
  end if;
  if v_q.status not in ('sent', 'viewed', 'accepted') then
    raise exception 'Only a sent or accepted quotation can be confirmed (this one is %)', v_q.status using errcode = '22023';
  end if;
  select * into v_lead from leads where id = v_q.lead_id for update;
  if v_lead.booking_id is not null then
    raise exception 'This case already has a booking' using errcode = '23505';
  end if;

  v_prefix := coalesce(setting('brands') -> v_q.brand::text ->> 'short', case v_q.brand when 'euro_asia' then 'EA' else 'SL' end);
  v_number := v_prefix || '-' || v_yy || '-' || next_counter('tour:' || v_yy, v_start - 1);

  select coalesce(v.model, vt.name) into v_model
  from (select v_q.vehicle_id as vid, v_q.vehicle_type_id as vtid) x
  left join vehicles v on v.id = x.vid
  left join vehicle_types vt on vt.id = coalesce(x.vtid, v.vehicle_type_id);

  if v_q.status <> 'accepted' then
    update quotations set status = 'accepted', accepted_at = now(), accepted_name = coalesce(accepted_name, 'Confirmed by staff')
    where id = v_q.id;
  end if;

  insert into bookings(tour_number, lead_id, quotation_id, customer_id, brand, status, tour_start, tour_end,
    passengers, vehicle_type_id, vehicle_model, vehicle_id, driver_id, total_price, currency, terms_id)
  values (v_number, v_lead.id, v_q.id, v_lead.customer_id, v_q.brand, 'confirmed', v_q.tour_start, v_q.tour_end,
    v_q.passengers, v_q.vehicle_type_id, v_model, v_q.vehicle_id, v_q.driver_id, v_q.total_price, v_q.currency,
    coalesce(v_q.terms_id, (select id from agreement_terms where is_current limit 1)))
  returning * into v_b;

  insert into booking_complimentary(booking_id, title, sort_order)
  select v_b.id, t.title, t.ord from unnest(v_q.complimentary) with ordinality as t(title, ord);

  perform set_config('app.bulk', 'on', true);
  insert into itinerary_items(booking_id, day_number, sort_order, item_date, start_time, place_id, title, description, location_text)
  select v_b.id, s.day_number, s.sort_order, v_q.tour_start + (s.day_number - 1), s.start_time, s.place_id,
         coalesce(p.name, s.custom_title), coalesce(s.note, p.description), p.district
  from quotation_stops s left join places p on p.id = s.place_id
  where s.quotation_id = v_q.id;
  perform set_config('app.bulk', 'off', true);

  insert into confirmation_details(booking_id) values (v_b.id);

  perform set_config('app.via_fn', 'on', true);
  update leads set booking_id = v_b.id where id = v_lead.id;
  perform set_config('app.via_fn', 'off', true);

  perform log_lead_event(v_lead.id, 'booking_confirmed', 'Booking confirmed with tour number ' || v_number,
    p_note, 'worker', jsonb_build_object('booking_id', v_b.id, 'tour_number', v_number, 'quotation_id', v_q.id));

  if v_b.driver_id is not null then
    perform notify_worker((select worker_id from drivers where id = v_b.driver_id), 'New tour ' || v_number,
      'You are assigned from ' || to_char(v_b.tour_start, 'DD Mon') || ' to ' || to_char(v_b.tour_end, 'DD Mon YYYY') || '.',
      '/tours/' || v_b.id);
  end if;

  if v_lead.stage not in ('confirmation_details', 'sending_pdf', 'all_done') then
    perform _apply_stage(v_lead.id, 'confirmation_details', p_note, null, 'worker');
  end if;
  return v_b;
end $$;

-- Ops: assign driver and vehicle (needs bookings.assign or bookings.edit).
create or replace function public.assign_booking(p_booking_id uuid, p_driver_id uuid, p_vehicle_id uuid)
returns public.bookings language plpgsql security definer set search_path = public as $$
declare
  v_b bookings;
  v_model text;
  v_type uuid;
begin
  if not (has_permission('bookings.assign') or has_permission('bookings.edit')) then
    raise exception 'You are not allowed to assign drivers' using errcode = '42501';
  end if;
  if p_vehicle_id is not null then
    select model, vehicle_type_id into v_model, v_type from vehicles where id = p_vehicle_id;
  end if;
  update bookings set
    driver_id = p_driver_id,
    vehicle_id = p_vehicle_id,
    vehicle_model = coalesce(v_model, vehicle_model),
    vehicle_type_id = coalesce(v_type, vehicle_type_id)
  where id = p_booking_id returning * into v_b;
  if not found then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;
  return v_b;
end $$;

-- Which drivers / vehicles are busy between two dates (for clash warnings).
create or replace function public.busy_resources(p_start date, p_end date, p_exclude_booking uuid default null)
returns table(driver_id uuid, vehicle_id uuid, tour_number text, tour_start date, tour_end date)
language sql stable security definer set search_path = public as $$
  select b.driver_id, b.vehicle_id, b.tour_number, b.tour_start, b.tour_end
  from bookings b
  where is_active_worker()
    and b.status in ('confirmed', 'ongoing')
    and b.tour_start <= p_end and b.tour_end >= p_start
    and (p_exclude_booking is null or b.id <> p_exclude_booking);
$$;

create or replace function public.confirm_payment(p_payment_id uuid)
returns public.payments language plpgsql security definer set search_path = public as $$
declare
  v_p payments;
begin
  if not has_permission('payments.confirm') then
    raise exception 'You are not allowed to confirm payments' using errcode = '42501';
  end if;
  update payments set confirmed_by = auth.uid(), confirmed_at = now()
  where id = p_payment_id and confirmed_by is null returning * into v_p;
  return v_p;
end $$;

create or replace function public.handle_change_request(p_request_id uuid, p_status public.change_request_status, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_r itinerary_change_requests;
  v_lead uuid;
begin
  if not has_permission('itinerary.edit') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update itinerary_change_requests set status = p_status, handled_by = auth.uid(), handled_at = now()
  where id = p_request_id returning * into v_r;
  if not found then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  select lead_id into v_lead from bookings where id = v_r.booking_id;
  perform log_lead_event(v_lead, 'change_request_' || p_status::text, 'Change request ' || p_status::text, p_note, 'worker', jsonb_build_object('request_id', v_r.id));
end $$;

-- Reports (Admin, Accountant)
create or replace function public.report_summary(p_months int default 12)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_from date := (date_trunc('month', current_date) - make_interval(months => greatest(p_months, 1) - 1))::date;
begin
  if not has_permission('reports.view') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'from', v_from,
    'bookings_per_month', coalesce((
      select jsonb_agg(jsonb_build_object('month', m, 'count', n) order by m)
      from (select to_char(date_trunc('month', tour_start), 'YYYY-MM') m, count(*) n
            from bookings where status <> 'cancelled' and tour_start >= v_from group by 1) x), '[]'::jsonb),
    'booked_by_currency', coalesce((
      select jsonb_agg(jsonb_build_object('currency', currency, 'amount', amount, 'count', n) order by amount desc)
      from (select currency, sum(total_price) amount, count(*) n
            from bookings where status <> 'cancelled' and tour_start >= v_from group by currency) x), '[]'::jsonb),
    'received_by_currency', coalesce((
      select jsonb_agg(jsonb_build_object('currency', currency, 'amount', amount) order by amount desc)
      from (select p.currency, sum(p.amount) amount
            from payments p where p.confirmed_by is not null and p.received_at >= v_from group by p.currency) x), '[]'::jsonb),
    'quotation_rate', (
      select jsonb_build_object(
        'leads_quoted', count(distinct q.lead_id),
        'leads_booked', count(distinct b.lead_id))
      from quotations q
      left join bookings b on b.lead_id = q.lead_id and b.status <> 'cancelled'
      where q.status <> 'draft' and q.created_at >= v_from),
    'busiest_destinations', coalesce((
      select jsonb_agg(jsonb_build_object('name', name, 'count', n) order by n desc)
      from (select p.name, count(*) n
            from itinerary_items i join places p on p.id = i.place_id join bookings b on b.id = i.booking_id
            where b.status <> 'cancelled' and b.tour_start >= v_from
            group by p.name order by count(*) desc limit 10) x), '[]'::jsonb),
    'leads_by_source', coalesce((
      select jsonb_agg(jsonb_build_object('source', source, 'count', n) order by n desc)
      from (select c.source, count(*) n from leads l join customers c on c.id = l.customer_id
            where l.created_at >= v_from group by c.source) x), '[]'::jsonb),
    'pipeline', coalesce((select jsonb_object_agg(stage, n) from (select stage, count(*) n from leads group by stage) x), '{}'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------
-- 14. Driver functions (drivers never see the total price)
-- ---------------------------------------------------------------------
create or replace function public.my_driver_id()
returns uuid language sql stable security definer set search_path = public as $$
  select d.id from drivers d join workers w on w.id = d.worker_id
  where w.id = auth.uid() and w.is_active;
$$;

create or replace function public._amount_due(p_booking_id uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select greatest(coalesce(b.total_price, 0) - coalesce((
    select sum(p.amount) from payments p where p.booking_id = b.id and p.currency = b.currency), 0), 0)
  from bookings b where b.id = p_booking_id;
$$;

create or replace function public.driver_my_tours()
returns table(
  booking_id uuid, tour_number text, status public.booking_status, tour_start date, tour_end date,
  guest_name text, guest_whatsapp text, passengers int, vehicle_model text, plate_number text,
  pickup_point text, arrival_date date, arrival_time time, flight_number text,
  amount_due numeric, currency text, items_total int, items_done int
) language sql stable security definer set search_path = public as $$
  select b.id, b.tour_number, b.status, b.tour_start, b.tour_end,
         c.full_name, c.whatsapp, b.passengers, coalesce(v.model, b.vehicle_model), v.plate_number,
         cd.pickup_point, cd.arrival_date, cd.arrival_time, cd.flight_number,
         _amount_due(b.id), b.currency,
         (select count(*)::int from itinerary_items i where i.booking_id = b.id),
         (select count(*)::int from itinerary_items i where i.booking_id = b.id and i.is_done)
  from bookings b
  join customers c on c.id = b.customer_id
  left join vehicles v on v.id = b.vehicle_id
  left join confirmation_details cd on cd.booking_id = b.id
  where b.driver_id = my_driver_id() and my_driver_id() is not null and b.status <> 'cancelled'
  order by b.tour_start;
$$;

create or replace function public.driver_tour(p_booking_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_driver uuid := my_driver_id();
begin
  if v_driver is null or not exists (select 1 from bookings where id = p_booking_id and driver_id = v_driver) then
    raise exception 'Tour not found' using errcode = 'P0002';
  end if;
  return _booking_json(p_booking_id, false)
    || jsonb_build_object('amount_due', _amount_due(p_booking_id),
       'payments', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'amount', p.amount, 'currency', p.currency,
           'method', p.method, 'type', p.type, 'received_at', p.received_at, 'confirmed', p.confirmed_by is not null) order by p.received_at)
         from payments p where p.booking_id = p_booking_id and p.recorded_by = auth.uid()), '[]'::jsonb));
end $$;

create or replace function public.driver_set_item_done(p_item_id uuid, p_done boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update itinerary_items i set is_done = p_done, updated_by_type = 'worker'
  from bookings b
  where i.id = p_item_id and b.id = i.booking_id and b.driver_id = my_driver_id() and my_driver_id() is not null;
  if not found then
    raise exception 'Stop not found' using errcode = 'P0002';
  end if;
end $$;

create or replace function public.driver_update_item(p_item_id uuid, p_title text, p_start_time time, p_description text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update itinerary_items i set
    title = coalesce(nullif(trim(p_title), ''), i.title),
    start_time = p_start_time,
    description = p_description,
    updated_by_type = 'worker'
  from bookings b
  where i.id = p_item_id and b.id = i.booking_id and b.driver_id = my_driver_id() and my_driver_id() is not null;
  if not found then
    raise exception 'Stop not found' using errcode = 'P0002';
  end if;
end $$;

create or replace function public.driver_record_payment(
  p_booking_id uuid, p_amount numeric, p_currency text, p_method public.payment_method,
  p_type public.payment_type default 'final_50', p_note text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_name text;
begin
  if my_driver_id() is null or not exists (select 1 from bookings where id = p_booking_id and driver_id = my_driver_id()) then
    raise exception 'Tour not found' using errcode = 'P0002';
  end if;
  select full_name into v_name from workers where id = auth.uid();
  insert into payments(booking_id, type, amount, currency, method, received_by, recorded_by, note)
  values (p_booking_id, p_type, p_amount, upper(p_currency), p_method, v_name, auth.uid(), p_note)
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 15. Public functions (guests use secret tokens; no table access)
-- ---------------------------------------------------------------------
create or replace function public.get_public_quotation(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if p_token is null or length(p_token) < 32 then
    return null;
  end if;
  select id into v_id from quotations where public_token = p_token and status <> 'draft';
  if v_id is null then
    return null;
  end if;
  return _quotation_json(v_id) - 'id' - 'lead_id' - 'code';
end $$;

create or replace function public.quotation_mark_viewed(p_token text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_q quotations;
  v_first boolean;
begin
  select * into v_q from quotations where public_token = p_token for update;
  if not found or v_q.status not in ('sent', 'viewed') or v_q.link_expires_at < now() then
    return;
  end if;
  v_first := v_q.first_viewed_at is null;
  update quotations set
    status = 'viewed',
    view_count = view_count + 1,
    first_viewed_at = coalesce(first_viewed_at, now()),
    last_viewed_at = now()
  where id = v_q.id;
  if v_first then
    perform log_lead_event(v_q.lead_id, 'quotation_viewed', 'Guest opened quotation v' || v_q.version || ' (first view)', null, 'system', jsonb_build_object('quotation_id', v_q.id));
    perform notify_lead_owner(v_q.lead_id, 'Quotation v' || v_q.version || ' opened', 'The guest opened the quotation link.');
  end if;
end $$;

create or replace function public.quotation_accept(p_token text, p_guest_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_q quotations;
begin
  if coalesce(trim(p_guest_name), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Please type your name to confirm.');
  end if;
  select * into v_q from quotations where public_token = p_token for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Quotation not found.');
  end if;
  if v_q.status = 'accepted' then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if v_q.status not in ('sent', 'viewed') or v_q.link_expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'This quotation can no longer be accepted.');
  end if;
  update quotations set status = 'accepted', accepted_at = now(), accepted_name = left(trim(p_guest_name), 120)
  where id = v_q.id;
  perform log_lead_event(v_q.lead_id, 'quotation_accepted',
    'Guest accepted quotation v' || v_q.version || ' through the link',
    'Confirmed by ' || left(trim(p_guest_name), 120), 'guest', jsonb_build_object('quotation_id', v_q.id));
  perform _apply_stage(v_q.lead_id, 'confirmation', null, null, 'guest');
  perform notify_lead_owner(v_q.lead_id, 'Quotation v' || v_q.version || ' accepted', left(trim(p_guest_name), 120) || ' accepted. Confirm the booking.');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.quotation_ask(p_token text, p_message text, p_guest_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_q quotations;
  v_lead leads;
begin
  if coalesce(trim(p_message), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Please write your question.');
  end if;
  select * into v_q from quotations where public_token = p_token;
  if not found or v_q.status = 'draft' then
    return jsonb_build_object('ok', false, 'error', 'Quotation not found.');
  end if;
  -- simple flood guard: max 10 guest questions per case per hour
  if (select count(*) from lead_events where lead_id = v_q.lead_id and actor_type = 'guest' and event_type = 'inquiry' and created_at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'error', 'Thank you, we already received your messages. We will reply soon.');
  end if;
  perform log_lead_event(v_q.lead_id, 'inquiry',
    'Inquiry from guest on quotation v' || v_q.version || coalesce(' (' || nullif(left(trim(p_guest_name), 120), '') || ')', ''),
    left(trim(p_message), 2000), 'guest', jsonb_build_object('quotation_id', v_q.id));
  select * into v_lead from leads where id = v_q.lead_id;
  if v_lead.stage = 'quotation' then
    perform _apply_stage(v_q.lead_id, 'inquiry', null, null, 'guest');
  end if;
  perform notify_lead_owner(v_q.lead_id, 'Guest question on ' || v_lead.code, left(trim(p_message), 200));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.quotation_decline(p_token text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_q quotations;
begin
  select * into v_q from quotations where public_token = p_token for update;
  if not found or v_q.status not in ('sent', 'viewed') then
    return jsonb_build_object('ok', false, 'error', 'This quotation cannot be declined.');
  end if;
  update quotations set status = 'declined', declined_at = now(), decline_reason = left(p_reason, 1000) where id = v_q.id;
  perform log_lead_event(v_q.lead_id, 'quotation_declined', 'Guest declined quotation v' || v_q.version, left(p_reason, 1000), 'guest', jsonb_build_object('quotation_id', v_q.id));
  perform notify_lead_owner(v_q.lead_id, 'Quotation v' || v_q.version || ' declined', coalesce(left(p_reason, 200), 'No reason given.'));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.get_public_tracking(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_b bookings;
  v_days int := coalesce((setting('tracking_days_after_tour'))::text::int, 30);
begin
  if p_token is null or length(p_token) < 32 then
    return null;
  end if;
  select * into v_b from bookings where tracking_token = p_token;
  if not found then
    return null;
  end if;
  if current_date > v_b.tour_end + v_days then
    return jsonb_build_object('expired', true, 'tour_number', v_b.tour_number,
      'company', (select value -> v_b.brand::text from settings where key = 'brands'));
  end if;
  return (_booking_json(v_b.id, false) - 'id' - 'lead_id' - 'code' - 'guest_whatsapp' - 'tracking_token')
    || jsonb_build_object('expired', false,
      'open_requests', (select count(*) from itinerary_change_requests r where r.booking_id = v_b.id and r.status = 'open'));
end $$;

create or replace function public.tracking_request_change(p_token text, p_message text, p_item_id uuid default null, p_guest_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_b bookings;
  v_id uuid;
begin
  if coalesce(trim(p_message), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Please write what you would like to change.');
  end if;
  select * into v_b from bookings where tracking_token = p_token;
  if not found or v_b.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'error', 'Tour not found.');
  end if;
  if p_item_id is not null and not exists (select 1 from itinerary_items where id = p_item_id and booking_id = v_b.id) then
    p_item_id := null;
  end if;
  if (select count(*) from itinerary_change_requests where booking_id = v_b.id and created_at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'error', 'Thank you, we already received your requests.');
  end if;
  insert into itinerary_change_requests(booking_id, item_id, message, guest_name)
  values (v_b.id, p_item_id, left(trim(p_message), 2000), left(trim(p_guest_name), 120))
  returning id into v_id;
  perform log_lead_event(v_b.lead_id, 'change_request', 'Guest requested a change to tour ' || v_b.tour_number,
    left(trim(p_message), 2000), 'guest', jsonb_build_object('request_id', v_id, 'item_id', p_item_id));
  perform notify_role_key('operations', 'Change request: ' || v_b.tour_number, left(trim(p_message), 200), '/bookings/' || v_b.id);
  perform notify_lead_owner(v_b.lead_id, 'Change request: ' || v_b.tour_number, left(trim(p_message), 200));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.get_driver_invite(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_i driver_invites;
begin
  select * into v_i from driver_invites where token = p_token;
  if not found then
    return jsonb_build_object('valid', false, 'reason', 'not_found');
  end if;
  if v_i.used_at is not null then
    return jsonb_build_object('valid', false, 'reason', 'used');
  end if;
  if v_i.expires_at < now() then
    return jsonb_build_object('valid', false, 'reason', 'expired');
  end if;
  return jsonb_build_object('valid', true, 'note', v_i.note, 'expires_at', v_i.expires_at,
    'vehicle_types', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'seat_capacity', seat_capacity) order by sort_order) from vehicle_types), '[]'::jsonb));
end $$;

-- Driver self-registration. Creates a driver and (optionally) a vehicle, both waiting for approval.
create or replace function public.submit_driver_form(p_token text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_i driver_invites;
  v_driver uuid;
  v_vehicle uuid;
  v_langs text[];
begin
  select * into v_i from driver_invites where token = p_token for update;
  if not found or v_i.used_at is not null or v_i.expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'This link is no longer valid. Please ask for a new one.');
  end if;
  if coalesce(trim(p_payload ->> 'full_name'), '') = '' or coalesce(trim(p_payload ->> 'phone'), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Name and phone are required.');
  end if;
  select coalesce(array_agg(left(trim(x), 40)), '{}') into v_langs
  from jsonb_array_elements_text(coalesce(p_payload -> 'languages', '[]'::jsonb)) x where trim(x) <> '';

  insert into drivers(full_name, phone, whatsapp, email, photo_key, sltda_license_no, languages, status)
  values (left(trim(p_payload ->> 'full_name'), 120), left(trim(p_payload ->> 'phone'), 40),
          nullif(left(trim(coalesce(p_payload ->> 'whatsapp', '')), 40), ''),
          nullif(left(trim(coalesce(p_payload ->> 'email', '')), 120), ''),
          nullif(p_payload ->> 'photo_key', ''),
          nullif(left(trim(coalesce(p_payload ->> 'sltda_license_no', '')), 60), ''),
          v_langs, 'pending_review')
  returning id into v_driver;

  if coalesce(trim(p_payload ->> 'plate_number'), '') <> '' and (p_payload ->> 'vehicle_type_id') is not null then
    if exists (select 1 from vehicles where plate_number = upper(trim(p_payload ->> 'plate_number'))) then
      select id into v_vehicle from vehicles where plate_number = upper(trim(p_payload ->> 'plate_number'));
    else
      insert into vehicles(vehicle_type_id, model, plate_number, colour, year, seats, photo_key, status)
      values ((p_payload ->> 'vehicle_type_id')::uuid,
              coalesce(nullif(left(trim(coalesce(p_payload ->> 'model', '')), 80), ''), 'Unknown model'),
              left(trim(p_payload ->> 'plate_number'), 20),
              nullif(left(trim(coalesce(p_payload ->> 'colour', '')), 40), ''),
              nullif(p_payload ->> 'year', '')::int,
              nullif(p_payload ->> 'seats', '')::int,
              nullif(p_payload ->> 'vehicle_photo_key', ''),
              'pending_review')
      returning id into v_vehicle;
    end if;
    insert into vehicle_drivers(vehicle_id, driver_id, is_primary)
    values (v_vehicle, v_driver, not exists (select 1 from vehicle_drivers where vehicle_id = v_vehicle and is_primary))
    on conflict do nothing;
  end if;

  update driver_invites set used_at = now(), driver_id = v_driver where id = v_i.id;
  perform notify_role_key('admin', 'New driver waiting for approval', left(trim(p_payload ->> 'full_name'), 120), '/admin/drivers');
  perform notify_role_key('operations', 'New driver waiting for approval', left(trim(p_payload ->> 'full_name'), 120), '/admin/drivers');
  return jsonb_build_object('ok', true);
end $$;

-- Validates an upload token for the public driver form (used by /api/uploads/sign).
create or replace function public.driver_invite_is_valid(p_token text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from driver_invites where token = p_token and used_at is null and expires_at > now());
$$;

-- ---------------------------------------------------------------------
-- 16. Reminders and the daily job
-- ---------------------------------------------------------------------
create or replace function public._create_reminders(
  p_rule           public.reminder_rules,
  p_lead_id        uuid,
  p_booking_id     uuid,
  p_due            date,
  p_message        text,
  p_whatsapp_to    text,
  p_whatsapp_text  text,
  p_driver_worker  uuid,
  p_owner_role     uuid,
  p_owner_worker   uuid
) returns int language plpgsql security definer set search_path = public as $$
declare
  v_n    int := 0;
  v_id   uuid;
  v_role uuid;
  v_link text := case when p_booking_id is not null then '/bookings/' || p_booking_id else '/cases/' || p_lead_id end;
begin
  foreach v_role in array coalesce(p_rule.target_role_ids, '{}'::uuid[]) loop
    v_id := null;
    insert into reminders(rule_id, lead_id, booking_id, due_date, target_role_id, message, whatsapp_to, whatsapp_text)
    values (p_rule.id, p_lead_id, p_booking_id, p_due, v_role, p_message, p_whatsapp_to, p_whatsapp_text)
    on conflict do nothing returning id into v_id;
    if v_id is not null then
      v_n := v_n + 1;
      perform notify_role(v_role, 'Reminder: ' || p_rule.name, p_message, v_link);
    end if;
  end loop;

  if p_rule.include_driver and p_driver_worker is not null then
    v_id := null;
    insert into reminders(rule_id, lead_id, booking_id, due_date, target_worker_id, message, whatsapp_to, whatsapp_text)
    values (p_rule.id, p_lead_id, p_booking_id, p_due, p_driver_worker, p_message, null, null)
    on conflict do nothing returning id into v_id;
    if v_id is not null then
      v_n := v_n + 1;
      perform notify_worker(p_driver_worker, 'Reminder: ' || p_rule.name, p_message, '/tours/' || p_booking_id);
    end if;
  end if;

  if p_rule.target_case_owner and (p_owner_worker is not null or p_owner_role is not null) then
    v_id := null;
    insert into reminders(rule_id, lead_id, booking_id, due_date, target_worker_id, target_role_id, message, whatsapp_to, whatsapp_text)
    values (p_rule.id, p_lead_id, p_booking_id, p_due, p_owner_worker, case when p_owner_worker is null then p_owner_role end,
            p_message, p_whatsapp_to, p_whatsapp_text)
    on conflict do nothing returning id into v_id;
    if v_id is not null then
      v_n := v_n + 1;
      if p_owner_worker is not null then
        perform notify_worker(p_owner_worker, 'Reminder: ' || p_rule.name, p_message, v_link);
      else
        perform notify_role(p_owner_role, 'Reminder: ' || p_rule.name, p_message, v_link);
      end if;
    end if;
  end if;

  if v_n > 0 and p_lead_id is not null then
    perform log_lead_event(p_lead_id, 'reminder', 'Reminder: ' || p_rule.name, p_message, 'system',
      jsonb_build_object('rule_id', p_rule.id, 'due_date', p_due, 'booking_id', p_booking_id));
  end if;
  return v_n;
end $$;

-- Creates reminders for every active rule. Safe to run twice: a reminder is never created twice.
-- Looks back 3 days so a missed run still creates its reminders.
create or replace function public.generate_reminders(p_run_date date default null, p_base_url text default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_today date := coalesce(p_run_date, (now() at time zone 'Asia/Colombo')::date);
  v_base  text := rtrim(coalesce(p_base_url, setting('app_url') #>> '{}', ''), '/');
  r       reminder_rules;
  rec     record;
  v_vals  jsonb;
  v_total int := 0;
begin
  for r in select * from reminder_rules where is_active order by sort_order loop
    if r.anchor in ('tour_start', 'tour_end') then
      for rec in
        select b.id as booking_id, b.lead_id, b.tour_number, b.tracking_token,
               (case when r.anchor = 'tour_start' then b.tour_start else b.tour_end end) + r.days_offset as due,
               c.full_name as guest_name, c.whatsapp, d.full_name as driver_name, d.worker_id as driver_worker,
               l.owner_role_id, l.owner_worker_id
        from bookings b
        join customers c on c.id = b.customer_id
        join leads l on l.id = b.lead_id
        left join drivers d on d.id = b.driver_id
        where b.status in ('confirmed', 'ongoing')
          and (case when r.anchor = 'tour_start' then b.tour_start else b.tour_end end) + r.days_offset between v_today - 3 and v_today
      loop
        v_vals := jsonb_build_object('tour_number', rec.tour_number, 'guest_name', rec.guest_name,
          'driver_name', coalesce(rec.driver_name, 'your driver'),
          'tracking_link', v_base || '/track/' || rec.tracking_token);
        v_total := v_total + _create_reminders(r, rec.lead_id, rec.booking_id, rec.due,
          fill_placeholders(r.message, v_vals), rec.whatsapp, fill_placeholders(r.guest_message, v_vals),
          rec.driver_worker, rec.owner_role_id, rec.owner_worker_id);
      end loop;

    elsif r.anchor = 'quotation_sent' then
      for rec in
        select q.lead_id, q.public_token, ((q.sent_at at time zone 'Asia/Colombo')::date + r.days_offset) as due,
               c.full_name as guest_name, c.whatsapp, l.owner_role_id, l.owner_worker_id
        from quotations q
        join leads l on l.id = q.lead_id
        join customers c on c.id = l.customer_id
        where q.status in ('sent', 'viewed')
          and q.sent_at is not null
          and (q.sent_at at time zone 'Asia/Colombo')::date + r.days_offset between v_today - 3 and v_today
          and l.stage in ('quotation', 'inquiry')
          and not exists (
            select 1 from lead_events e
            where e.lead_id = q.lead_id and e.actor_type = 'guest' and e.created_at > q.sent_at)
      loop
        v_vals := jsonb_build_object('guest_name', rec.guest_name, 'quotation_link', v_base || '/q/' || rec.public_token);
        v_total := v_total + _create_reminders(r, rec.lead_id, null, rec.due,
          fill_placeholders(r.message, v_vals), rec.whatsapp, fill_placeholders(r.guest_message, v_vals),
          null, rec.owner_role_id, rec.owner_worker_id);
      end loop;

    elsif r.anchor = 'lead_created' then
      for rec in
        select l.id as lead_id, ((l.created_at at time zone 'Asia/Colombo')::date + r.days_offset) as due,
               c.full_name as guest_name, c.whatsapp, l.owner_role_id, l.owner_worker_id
        from leads l join customers c on c.id = l.customer_id
        where l.stage not in ('all_done', 'lost', 'cancelled')
          and (l.created_at at time zone 'Asia/Colombo')::date + r.days_offset between v_today - 3 and v_today
      loop
        v_vals := jsonb_build_object('guest_name', rec.guest_name);
        v_total := v_total + _create_reminders(r, rec.lead_id, null, rec.due,
          fill_placeholders(r.message, v_vals), rec.whatsapp, fill_placeholders(r.guest_message, v_vals),
          null, rec.owner_role_id, rec.owner_worker_id);
      end loop;
    end if;
  end loop;
  return v_total;
end $$;

-- Daily housekeeping: expire links, move tours to ongoing / completed, wake snoozed reminders.
create or replace function public.daily_maintenance(p_run_date date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_today   date := coalesce(p_run_date, (now() at time zone 'Asia/Colombo')::date);
  v_expired int;
  v_started int;
  v_done    int;
  v_woken   int;
begin
  with x as (
    update quotations set status = 'expired'
    where status in ('sent', 'viewed') and link_expires_at < now()
    returning id, lead_id, version
  ), e as (
    insert into lead_events(lead_id, event_type, title, actor_type, data)
    select lead_id, 'quotation_expired', 'Quotation v' || version || ' link expired', 'system', jsonb_build_object('quotation_id', id) from x
    returning 1
  ) select count(*) into v_expired from e;

  update bookings set status = 'ongoing'
  where status = 'confirmed' and tour_start <= v_today and tour_end >= v_today;
  get diagnostics v_started = row_count;

  update bookings set status = 'completed'
  where status in ('confirmed', 'ongoing') and tour_end < v_today;
  get diagnostics v_done = row_count;

  update reminders set status = 'pending', snoozed_until = null
  where status = 'snoozed' and snoozed_until <= v_today;
  get diagnostics v_woken = row_count;

  return jsonb_build_object('quotations_expired', v_expired, 'tours_started', v_started,
    'tours_completed', v_done, 'reminders_woken', v_woken);
end $$;

-- Staff action on a reminder.
create or replace function public.update_reminder(p_reminder_id uuid, p_status public.reminder_status, p_snooze_days int default 1)
returns void language plpgsql security definer set search_path = public as $$
begin
  update reminders set
    status = p_status,
    snoozed_until = case when p_status = 'snoozed' then (now() at time zone 'Asia/Colombo')::date + greatest(p_snooze_days, 1) end,
    completed_by = case when p_status in ('done', 'dismissed') then auth.uid() end,
    completed_at = case when p_status in ('done', 'dismissed') then now() end
  where id = p_reminder_id
    and (target_worker_id = auth.uid() or target_role_id = current_worker_role_id() or is_admin());
  if not found then
    raise exception 'Reminder not found' using errcode = 'P0002';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 17. Row Level Security
-- ---------------------------------------------------------------------
alter table public.roles                     enable row level security;
alter table public.permissions               enable row level security;
alter table public.role_permissions          enable row level security;
alter table public.workers                   enable row level security;
alter table public.login_attempts            enable row level security;
alter table public.settings                  enable row level security;
alter table public.counters                  enable row level security;
alter table public.customers                 enable row level security;
alter table public.leads                     enable row level security;
alter table public.lead_events               enable row level security;
alter table public.message_templates         enable row level security;
alter table public.places                    enable row level security;
alter table public.itinerary_templates       enable row level security;
alter table public.template_stops            enable row level security;
alter table public.vehicle_types             enable row level security;
alter table public.vehicles                  enable row level security;
alter table public.drivers                   enable row level security;
alter table public.vehicle_drivers           enable row level security;
alter table public.driver_invites            enable row level security;
alter table public.agreement_terms           enable row level security;
alter table public.quotations                enable row level security;
alter table public.quotation_stops           enable row level security;
alter table public.bookings                  enable row level security;
alter table public.booking_complimentary     enable row level security;
alter table public.itinerary_items           enable row level security;
alter table public.itinerary_change_requests enable row level security;
alter table public.confirmation_details      enable row level security;
alter table public.payments                  enable row level security;
alter table public.case_files                enable row level security;
alter table public.reminder_rules            enable row level security;
alter table public.reminders                 enable row level security;
alter table public.notifications             enable row level security;
alter table public.audit_log                 enable row level security;
-- login_attempts and counters: no policies = only the service role / functions.

-- Access
create policy roles_read   on public.roles for select to authenticated using (is_active_worker());
create policy roles_insert on public.roles for insert to authenticated with check (has_permission('roles.manage'));
create policy roles_update on public.roles for update to authenticated using (has_permission('roles.manage')) with check (has_permission('roles.manage'));
create policy roles_delete on public.roles for delete to authenticated using (has_permission('roles.manage') and not is_system);

create policy permissions_read on public.permissions for select to authenticated using (is_active_worker());

create policy role_permissions_read  on public.role_permissions for select to authenticated using (is_active_worker());
create policy role_permissions_write on public.role_permissions for all to authenticated
  using (has_permission('roles.manage')) with check (has_permission('roles.manage'));

create policy workers_read   on public.workers for select to authenticated using (is_active_worker() or id = auth.uid());
create policy workers_update on public.workers for update to authenticated
  using (id = auth.uid() or has_permission('workers.manage'))
  with check (id = auth.uid() or has_permission('workers.manage'));
-- No insert/delete policy: worker accounts are created server-side with the service-role key.

create policy settings_read  on public.settings for select to authenticated using (is_active_worker());
create policy settings_write on public.settings for all to authenticated
  using (has_permission('settings.edit')) with check (has_permission('settings.edit'));

-- Customers and pipeline
create policy customers_read   on public.customers for select to authenticated using (has_permission('cases.view'));
create policy customers_insert on public.customers for insert to authenticated with check (has_permission('customers.create'));
create policy customers_update on public.customers for update to authenticated using (has_permission('customers.edit')) with check (has_permission('customers.edit'));

create policy leads_read   on public.leads for select to authenticated using (has_permission('cases.view'));
create policy leads_insert on public.leads for insert to authenticated with check (has_permission('customers.create'));
create policy leads_update on public.leads for update to authenticated using (has_permission('customers.edit')) with check (has_permission('customers.edit'));

create policy lead_events_read   on public.lead_events for select to authenticated using (has_permission('cases.view'));
create policy lead_events_insert on public.lead_events for insert to authenticated
  with check (has_permission('cases.view') and actor_type = 'worker' and actor_worker_id = auth.uid());
-- No update/delete policy: history is append only.

create policy message_templates_read  on public.message_templates for select to authenticated using (is_active_worker());
create policy message_templates_write on public.message_templates for all to authenticated
  using (has_permission('messages.manage')) with check (has_permission('messages.manage'));

-- Catalog and fleet
create policy places_read  on public.places for select to authenticated using (is_active_worker());
create policy places_write on public.places for all to authenticated
  using (has_permission('places.manage')) with check (has_permission('places.manage'));

create policy itinerary_templates_read  on public.itinerary_templates for select to authenticated using (is_active_worker());
create policy itinerary_templates_write on public.itinerary_templates for all to authenticated
  using (has_permission('templates.manage')) with check (has_permission('templates.manage'));

create policy template_stops_read  on public.template_stops for select to authenticated using (is_active_worker());
create policy template_stops_write on public.template_stops for all to authenticated
  using (has_permission('templates.manage')) with check (has_permission('templates.manage'));

create policy vehicle_types_read  on public.vehicle_types for select to authenticated using (is_active_worker());
create policy vehicle_types_write on public.vehicle_types for all to authenticated
  using (has_permission('fleet.edit')) with check (has_permission('fleet.edit'));

create policy vehicles_read on public.vehicles for select to authenticated
  using (has_permission('fleet.view') or has_permission('quotations.create') or has_permission('bookings.view'));
create policy vehicles_write on public.vehicles for all to authenticated
  using (has_permission('fleet.edit')) with check (has_permission('fleet.edit'));

create policy drivers_read on public.drivers for select to authenticated
  using (has_permission('fleet.view') or has_permission('quotations.create') or has_permission('bookings.view') or worker_id = auth.uid());
create policy drivers_write on public.drivers for all to authenticated
  using (has_permission('fleet.edit')) with check (has_permission('fleet.edit'));

create policy vehicle_drivers_read on public.vehicle_drivers for select to authenticated
  using (has_permission('fleet.view') or has_permission('quotations.create') or has_permission('bookings.view'));
create policy vehicle_drivers_write on public.vehicle_drivers for all to authenticated
  using (has_permission('fleet.edit')) with check (has_permission('fleet.edit'));

create policy driver_invites_all on public.driver_invites for all to authenticated
  using (has_permission('fleet.edit')) with check (has_permission('fleet.edit'));

-- Terms
create policy agreement_terms_read  on public.agreement_terms for select to authenticated using (is_active_worker());
create policy agreement_terms_write on public.agreement_terms for all to authenticated
  using (has_permission('terms.edit')) with check (has_permission('terms.edit'));

-- Quotations
create policy quotations_read   on public.quotations for select to authenticated using (has_permission('quotations.view'));
create policy quotations_insert on public.quotations for insert to authenticated with check (has_permission('quotations.create'));
create policy quotations_update on public.quotations for update to authenticated using (has_permission('quotations.create')) with check (has_permission('quotations.create'));

create policy quotation_stops_read  on public.quotation_stops for select to authenticated using (has_permission('quotations.view'));
create policy quotation_stops_write on public.quotation_stops for all to authenticated
  using (has_permission('quotations.create')) with check (has_permission('quotations.create'));

-- Bookings
create policy bookings_read   on public.bookings for select to authenticated using (has_permission('bookings.view'));
create policy bookings_insert on public.bookings for insert to authenticated with check (has_permission('bookings.edit'));
create policy bookings_update on public.bookings for update to authenticated using (has_permission('bookings.edit')) with check (has_permission('bookings.edit'));
create policy bookings_delete on public.bookings for delete to authenticated using (has_permission('bookings.delete'));

create policy booking_complimentary_read  on public.booking_complimentary for select to authenticated using (has_permission('bookings.view'));
create policy booking_complimentary_write on public.booking_complimentary for all to authenticated
  using (has_permission('bookings.edit')) with check (has_permission('bookings.edit'));

create policy itinerary_items_read  on public.itinerary_items for select to authenticated using (has_permission('bookings.view'));
create policy itinerary_items_write on public.itinerary_items for all to authenticated
  using (has_permission('itinerary.edit')) with check (has_permission('itinerary.edit'));

create policy change_requests_read   on public.itinerary_change_requests for select to authenticated using (has_permission('bookings.view'));
create policy change_requests_insert on public.itinerary_change_requests for insert to authenticated with check (has_permission('itinerary.edit'));
create policy change_requests_update on public.itinerary_change_requests for update to authenticated using (has_permission('itinerary.edit')) with check (has_permission('itinerary.edit'));

create policy confirmation_read  on public.confirmation_details for select to authenticated using (has_permission('bookings.view'));
create policy confirmation_write on public.confirmation_details for all to authenticated
  using (has_permission('confirmation_details.edit')) with check (has_permission('confirmation_details.edit'));

create policy payments_read   on public.payments for select to authenticated using (has_permission('payments.view'));
create policy payments_insert on public.payments for insert to authenticated with check (has_permission('payments.record'));
create policy payments_update on public.payments for update to authenticated
  using (has_permission('payments.confirm') or (has_permission('payments.record') and confirmed_by is null))
  with check (has_permission('payments.confirm') or has_permission('payments.record'));

create policy case_files_read   on public.case_files for select to authenticated using (has_permission('cases.view'));
create policy case_files_insert on public.case_files for insert to authenticated with check (has_permission('cases.view'));

-- System
create policy reminder_rules_read  on public.reminder_rules for select to authenticated using (is_active_worker());
create policy reminder_rules_write on public.reminder_rules for all to authenticated
  using (has_permission('reminders.manage')) with check (has_permission('reminders.manage'));

create policy reminders_read on public.reminders for select to authenticated
  using (target_worker_id = auth.uid() or target_role_id = current_worker_role_id() or is_admin());

create policy notifications_read   on public.notifications for select to authenticated using (worker_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated using (worker_id = auth.uid()) with check (worker_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (worker_id = auth.uid());

create policy audit_log_read on public.audit_log for select to authenticated using (has_permission('audit.view'));

-- ---------------------------------------------------------------------
-- 18. Grants
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
revoke all on public.counters, public.login_attempts from authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

-- Internal helpers: only callable from other functions / the service role.
revoke execute on function public.next_counter(text, bigint) from authenticated;
revoke execute on function public.log_lead_event(uuid, text, text, text, public.actor_type, jsonb, uuid, uuid) from authenticated;
revoke execute on function public.notify_worker(uuid, text, text, text) from authenticated;
revoke execute on function public.notify_role(uuid, text, text, text) from authenticated;
revoke execute on function public.notify_role_key(text, text, text, text) from authenticated;
revoke execute on function public.notify_lead_owner(uuid, text, text) from authenticated;
revoke execute on function public._apply_stage(uuid, public.lead_stage, text, text, public.actor_type) from authenticated;
revoke execute on function public._quotation_json(uuid) from authenticated;
revoke execute on function public._booking_json(uuid, boolean) from authenticated;
revoke execute on function public._amount_due(uuid) from authenticated;
revoke execute on function public._create_reminders(public.reminder_rules, uuid, uuid, date, text, text, text, uuid, uuid, uuid) from authenticated;
revoke execute on function public.generate_reminders(date, text) from authenticated;
revoke execute on function public.daily_maintenance(date) from authenticated;

-- Public pages (guests, no login): only these functions.
grant execute on function public.get_public_quotation(text) to anon;
grant execute on function public.quotation_mark_viewed(text) to anon;
grant execute on function public.quotation_accept(text, text) to anon;
grant execute on function public.quotation_ask(text, text, text) to anon;
grant execute on function public.quotation_decline(text, text) to anon;
grant execute on function public.get_public_tracking(text) to anon;
grant execute on function public.tracking_request_change(text, text, uuid, text) to anon;
grant execute on function public.get_driver_invite(text) to anon;
grant execute on function public.submit_driver_form(text, jsonb) to anon;
grant execute on function public.driver_invite_is_valid(text) to anon;

-- =====================================================================
-- 19. Starting data
-- =====================================================================

-- Permissions catalogue (section 14)
insert into public.permissions(key, group_name, label, sort_order) values
  ('workers.manage',            'Workers and roles',    'Add workers, reset passwords, disable logins', 10),
  ('roles.manage',              'Workers and roles',    'Add roles and tick permissions', 11),
  ('cases.view',                'Customers and cases',  'View customers, cases and timelines', 20),
  ('customers.create',          'Customers and cases',  'Create new entries', 21),
  ('customers.edit',            'Customers and cases',  'Edit customers and cases', 22),
  ('leads.move_stage',          'Customers and cases',  'Move a case to another stage', 23),
  ('leads.handoff',             'Customers and cases',  'Move a case to another role', 24),
  ('quotations.view',           'Quotations',           'View quotations', 30),
  ('quotations.create',         'Quotations',           'Build and revise quotations', 31),
  ('quotations.send',           'Quotations',           'Create quotation links and send', 32),
  ('bookings.view',             'Bookings',             'View bookings', 40),
  ('bookings.edit',             'Bookings',             'Confirm and edit bookings', 41),
  ('bookings.assign',           'Bookings',             'Assign driver and vehicle', 42),
  ('bookings.cancel',           'Bookings',             'Cancel bookings', 43),
  ('bookings.delete',           'Bookings',             'Delete bookings', 44),
  ('price.view',                'Bookings',             'See the total price', 45),
  ('itinerary.edit',            'Bookings',             'Edit the tour itinerary', 46),
  ('confirmation_details.edit', 'Bookings',             'Fill confirmation details', 47),
  ('payments.view',             'Payments',             'View payments', 50),
  ('payments.record',           'Payments',             'Record payments', 51),
  ('payments.confirm',          'Payments',             'Confirm payments', 52),
  ('fleet.view',                'Fleet and catalog',    'View vehicles and drivers', 60),
  ('fleet.edit',                'Fleet and catalog',    'Add and edit vehicles and drivers, invite links', 61),
  ('fleet.approve',             'Fleet and catalog',    'Approve drivers and vehicles', 62),
  ('places.manage',             'Fleet and catalog',    'Add and edit places', 63),
  ('templates.manage',          'Fleet and catalog',    'Manage itinerary templates', 64),
  ('messages.manage',           'System',               'Edit message templates', 70),
  ('terms.edit',                'System',               'Edit terms (Includes, Excludes, Payment)', 71),
  ('settings.edit',             'System',               'Edit settings', 72),
  ('reminders.manage',          'System',               'Edit reminder rules', 73),
  ('reports.view',              'System',               'See reports', 74),
  ('audit.view',                'System',               'See the audit log', 75);

-- Five starting roles
insert into public.roles(key, name, description, is_system) values
  ('admin',         'Admin',         'Owns the system. Adds workers and roles, edits terms, vehicles, drivers, places. Sees everything.', true),
  ('booking_staff', 'Booking staff', 'Talks to guests on WhatsApp. Creates entries, builds itineraries, makes quotations, logs inquiries, sends PDFs.', true),
  ('operations',    'Operations',    'Confirms driver and vehicle availability, collects confirmation details, watches tours, handles change requests.', true),
  ('accountant',    'Accountant',    'Records and confirms the 50% payments, tracks unpaid balances, sees prices.', true),
  ('driver',        'Driver',        'Sees own tours, itinerary and amount due. Ticks stops done and records payments collected.', true);

insert into public.role_permissions(role_id, permission)
select r.id, p.key from public.roles r cross join public.permissions p where r.key = 'admin';

insert into public.role_permissions(role_id, permission)
select r.id, x.perm from public.roles r
cross join unnest(array[
  'cases.view', 'customers.create', 'customers.edit', 'leads.move_stage', 'leads.handoff',
  'quotations.view', 'quotations.create', 'quotations.send',
  'bookings.view', 'bookings.edit', 'bookings.assign', 'bookings.cancel', 'price.view',
  'itinerary.edit', 'confirmation_details.edit', 'payments.view', 'payments.record',
  'fleet.view', 'places.manage'
]) as x(perm)
where r.key = 'booking_staff';

insert into public.role_permissions(role_id, permission)
select r.id, x.perm from public.roles r
cross join unnest(array[
  'cases.view', 'leads.move_stage', 'leads.handoff', 'quotations.view',
  'bookings.view', 'bookings.assign', 'itinerary.edit', 'confirmation_details.edit',
  'fleet.view', 'fleet.edit', 'fleet.approve', 'places.manage'
]) as x(perm)
where r.key = 'operations';

insert into public.role_permissions(role_id, permission)
select r.id, x.perm from public.roles r
cross join unnest(array[
  'cases.view', 'bookings.view', 'price.view', 'payments.view', 'payments.record', 'payments.confirm', 'reports.view'
]) as x(perm)
where r.key = 'accountant';
-- Driver: no table permissions. Drivers use the driver_* functions only.

-- Settings
insert into public.settings(key, value, description) values
  ('brands', '{
     "euro_asia":         {"name": "Euro Asia", "short": "EA", "tagline": "Private tours of Sri Lanka", "whatsapp": "+94770000000", "phone": "+94 77 000 0000", "email": "hello@euroasia.lk", "website": "euroasia.lk", "logo_key": null},
     "sl_private_driver": {"name": "Sri Lanka Private Driver", "short": "SL", "tagline": "Your private driver in Sri Lanka", "whatsapp": "+94770000000", "phone": "+94 77 000 0000", "email": "hello@srilankaprivatedriver.com", "website": "srilankaprivatedriver.com", "logo_key": null}
   }'::jsonb, 'Brand names, short codes (tour number prefix), contact details and logos'),
  ('currencies', '["USD", "EUR", "GBP", "LKR"]'::jsonb, 'Currencies offered on quotations'),
  ('default_currency', '"USD"'::jsonb, 'Default currency for new quotations'),
  ('quotation_link_days', '14'::jsonb, 'Days a quotation link stays valid'),
  ('tracking_days_after_tour', '30'::jsonb, 'Days after the tour ends that the tracking link keeps working'),
  ('tour_number', '{"format": "{prefix}-{yy}-{seq}", "start": 1001}'::jsonb, 'Tour number format. Prefix comes from the brand short code'),
  ('stage_owner_roles', '{
     "new_entry": "booking_staff", "greetings_itinerary": "booking_staff", "quotation": "booking_staff",
     "inquiry": "booking_staff", "confirmation": "booking_staff", "confirmation_details": "operations",
     "sending_pdf": "booking_staff", "all_done": "admin"
   }'::jsonb, 'Default owner role for each stage'),
  ('default_complimentary', '["Local SIM card with data", "Train ride tickets (Kandy to Ella)"]'::jsonb, 'Pre-filled complimentary items on a new quotation'),
  ('app_url', '""'::jsonb, 'Public address of the app, used in reminder links (for example https://ops.euroasia.lk)'),
  ('lead_sources', '["website", "whatsapp", "referral", "facebook", "instagram", "tripadvisor", "email", "other"]'::jsonb, 'Where new entries come from');

-- Places (section 10; approximate coordinates, check before launch)
insert into public.places(name, district, category, lat, lng, typical_duration_min, description) values
  ('Bandaranaike Airport (CMB)',   'Gampaha',      'airport',      7.1808, 79.8841,  60, 'Sri Lanka''s main international airport near Negombo. Arrival and departure point for most tours.'),
  ('Colombo',                      'Colombo',      'city',         6.9271, 79.8612, 180, 'The busy commercial capital: Galle Face Green, Pettah markets, Gangaramaya Temple and colonial buildings.'),
  ('Negombo',                      'Gampaha',      'beach',        7.2008, 79.8737, 120, 'Relaxed fishing town and beach close to the airport, known for its lagoon and old Dutch canal.'),
  ('Pinnawala Elephant Orphanage', 'Kegalle',      'wildlife',     7.3005, 80.3886, 120, 'Care centre for orphaned elephants. Watch feeding time and the herd bathing in the river.'),
  ('Dambulla Cave Temple',         'Matale',       'heritage',     7.8567, 80.6492,  90, 'Five cave shrines filled with Buddha statues and painted ceilings, a UNESCO World Heritage Site.'),
  ('Sigiriya Rock Fortress',       'Matale',       'heritage',     7.9570, 80.7603, 180, 'Fifth-century rock fortress with frescoes, the Lion Gate and wide views from the summit.'),
  ('Habarana',                     'Anuradhapura', 'nature',       8.0376, 80.7524, 120, 'Quiet village in the Cultural Triangle and the base for Minneriya and Kaudulla elephant safaris.'),
  ('Polonnaruwa',                  'Polonnaruwa',  'heritage',     7.9403, 81.0188, 180, 'Medieval royal capital with well-kept palaces, temples and the Gal Vihara rock statues.'),
  ('Anuradhapura',                 'Anuradhapura', 'heritage',     8.3114, 80.4037, 240, 'Sri Lanka''s first ancient capital, with huge stupas and the sacred Sri Maha Bodhi tree.'),
  ('Kandy',                        'Kandy',        'city',         7.2906, 80.6337, 240, 'Hill capital by the lake, home of the Temple of the Sacred Tooth Relic, with the botanical gardens nearby.'),
  ('Nuwara Eliya',                 'Nuwara Eliya', 'hill_country', 6.9497, 80.7891, 180, 'Cool town among tea estates, with a tea factory visit and Gregory Lake.'),
  ('Horton Plains',                'Nuwara Eliya', 'nature',       6.8029, 80.8014, 240, 'High plateau national park with the walk to World''s End and Baker''s Falls.'),
  ('Ella',                         'Badulla',      'hill_country', 6.8667, 81.0466, 180, 'Mountain village known for the Nine Arches Bridge, Little Adam''s Peak and the scenic train.'),
  ('Haputale',                     'Badulla',      'hill_country', 6.7667, 80.9500, 150, 'Tea country town on a ridge with views to the south coast and Lipton''s Seat.'),
  ('Udawalawe National Park',      'Ratnapura',    'wildlife',     6.4740, 80.8982, 210, 'Open grasslands with some of the best chances of seeing wild elephants on a jeep safari.'),
  ('Yala National Park',           'Hambantota',   'wildlife',     6.3724, 81.5185, 240, 'Sri Lanka''s best-known park for leopards, elephants, sloth bears and birds.'),
  ('Tangalle',                     'Hambantota',   'beach',        6.0240, 80.7913, 180, 'Long quiet beaches and calm bays on the deep south coast.'),
  ('Mirissa',                      'Matara',       'beach',        5.9483, 80.4716, 180, 'Palm-lined beach town and the main base for blue whale and dolphin watching.'),
  ('Galle Fort',                   'Galle',        'heritage',     6.0268, 80.2170, 180, 'Walled 17th-century Dutch fort with cobbled streets, cafes, the lighthouse and rampart walks.'),
  ('Bentota',                      'Galle',        'beach',        6.4258, 79.9953, 180, 'Golden beach and river resort with water sports, turtle hatcheries and gardens.'),
  ('Trincomalee',                  'Trincomalee',  'beach',        8.5874, 81.2152, 180, 'Natural harbour on the east coast with Koneswaram Temple, Nilaveli beach and Pigeon Island.'),
  ('Arugam Bay',                   'Ampara',       'beach',        6.8407, 81.8350, 180, 'Laid-back east coast surf bay, best from May to October.'),
  ('Jaffna',                       'Jaffna',       'city',         9.6615, 80.0255, 240, 'Northern capital with Tamil culture, Nallur Kovil, the Dutch fort and island trips.'),
  ('Adam''s Peak (Sri Pada)',      'Ratnapura',    'nature',       6.8096, 80.4994, 420, 'Sacred mountain climbed at night to watch the sunrise from the summit.');

-- Vehicle types
insert into public.vehicle_types(name, seat_capacity, animation_key, sort_order) values
  ('Car',      3,  'car',     1),
  ('SUV',      4,  'suv',     2),
  ('Mini Van', 6,  'minivan', 3),
  ('Van',      9,  'van',     4),
  ('Mini Bus', 18, 'minibus', 5),
  ('Bus',      35, 'bus',     6);

-- Itinerary templates
with t as (
  insert into public.itinerary_templates(name, days, description)
  values ('Cultural Triangle 5 days', 5, 'Ancient cities, Sigiriya, Dambulla and Kandy, starting from the airport.')
  returning id
)
insert into public.template_stops(template_id, day_number, sort_order, place_id)
select t.id, s.day, s.ord, p.id
from t
cross join (values
  (1, 1, 'Bandaranaike Airport (CMB)'), (1, 2, 'Pinnawala Elephant Orphanage'), (1, 3, 'Habarana'),
  (2, 1, 'Sigiriya Rock Fortress'), (2, 2, 'Dambulla Cave Temple'),
  (3, 1, 'Polonnaruwa'),
  (4, 1, 'Anuradhapura'),
  (5, 1, 'Kandy'), (5, 2, 'Colombo')
) as s(day, ord, place)
join public.places p on p.name = s.place;

with t as (
  insert into public.itinerary_templates(name, days, description)
  values ('Hill Country and South Coast 7 days', 7, 'Tea country, the Ella train, a safari and the beaches of the south.')
  returning id
)
insert into public.template_stops(template_id, day_number, sort_order, place_id)
select t.id, s.day, s.ord, p.id
from t
cross join (values
  (1, 1, 'Bandaranaike Airport (CMB)'), (1, 2, 'Kandy'),
  (2, 1, 'Nuwara Eliya'),
  (3, 1, 'Horton Plains'), (3, 2, 'Ella'),
  (4, 1, 'Ella'),
  (5, 1, 'Udawalawe National Park'), (5, 2, 'Tangalle'),
  (6, 1, 'Mirissa'), (6, 2, 'Galle Fort'),
  (7, 1, 'Bentota'), (7, 2, 'Bandaranaike Airport (CMB)')
) as s(day, ord, place)
join public.places p on p.name = s.place;

with t as (
  insert into public.itinerary_templates(name, days, description)
  values ('Classic Sri Lanka 10 days', 10, 'The best of the island: culture, tea country, wildlife and beaches.')
  returning id
)
insert into public.template_stops(template_id, day_number, sort_order, place_id)
select t.id, s.day, s.ord, p.id
from t
cross join (values
  (1, 1, 'Bandaranaike Airport (CMB)'), (1, 2, 'Negombo'),
  (2, 1, 'Anuradhapura'),
  (3, 1, 'Sigiriya Rock Fortress'), (3, 2, 'Dambulla Cave Temple'),
  (4, 1, 'Polonnaruwa'), (4, 2, 'Habarana'),
  (5, 1, 'Kandy'),
  (6, 1, 'Nuwara Eliya'),
  (7, 1, 'Ella'),
  (8, 1, 'Yala National Park'),
  (9, 1, 'Mirissa'), (9, 2, 'Galle Fort'),
  (10, 1, 'Colombo'), (10, 2, 'Bandaranaike Airport (CMB)')
) as s(day, ord, place)
join public.places p on p.name = s.place;

-- Terms version 1
insert into public.agreement_terms(version, is_current, price_includes, price_excludes, payment_terms) values (
  1, true,
  array[
    'Private air-conditioned vehicle for the whole tour',
    'English-speaking chauffeur guide',
    'Fuel, highway tolls and parking',
    'Driver''s meals and accommodation',
    'Airport pickup and drop-off',
    'Bottled water in the vehicle',
    '24/7 support on WhatsApp'
  ],
  array[
    'Entrance fees to sites and national parks',
    'Hotel accommodation (unless stated)',
    'Meals and drinks for guests',
    'Safari jeep hire',
    'Tips and personal expenses',
    'Travel insurance'
  ],
  array[
    '50% advance payment to confirm the booking',
    'Remaining 50% on the last day of the tour',
    'Payment by bank transfer or cash (USD, EUR, GBP or LKR)',
    'Free cancellation up to 14 days before the tour starts'
  ]
);

-- Message templates (placeholders: {guest_name} {quotation_link} {tracking_link} {tour_number} {driver_name} {brand_name})
insert into public.message_templates(stage, title, body, sort_order) values
  ('greetings_itinerary', 'Greeting',
   E'Hello {guest_name}, thank you for contacting {brand_name}! 🌴\n\nWe would love to show you Sri Lanka. Could you share your travel dates, number of travellers and the places you would like to see? We will prepare a day-by-day plan for you.', 1),
  ('quotation', 'Quotation link',
   E'Dear {guest_name}, here is your personal quotation with the map and day-by-day plan:\n{quotation_link}\n\nYou can accept it or ask us a question right on the page.', 2),
  ('inquiry', 'Revised quotation',
   E'Dear {guest_name}, thank you for your feedback. Here is the updated quotation:\n{quotation_link}', 3),
  ('quotation', 'Follow-up',
   E'Hello {guest_name}, did you have a chance to look at your quotation? Happy to change anything you like.\n{quotation_link}', 4),
  ('confirmation', 'Booking confirmed',
   E'Wonderful news, {guest_name}! Your tour is confirmed. Your tour number is {tour_number}.\n\nTo finish, please send us your flight number, arrival time, pickup point and the names of all travellers.', 5),
  ('sending_pdf', 'Agreement and tracking link',
   E'Dear {guest_name}, attached is your tour agreement for {tour_number}.\n\nYour driver will be {driver_name}. You can follow your tour and itinerary here:\n{tracking_link}\n\nSee you soon in Sri Lanka!', 6),
  ('all_done', 'Thank you',
   E'Thank you for travelling with {brand_name}, {guest_name}! We hope you loved Sri Lanka. A short review would mean a lot to us. 🙏', 7);

-- Reminder rules (section 11). R1 is on. R2 and R3 are suggested: switch them on in Admin > Reminders.
insert into public.reminder_rules(name, anchor, days_offset, target_role_ids, include_driver, target_case_owner, message, guest_message, is_active, sort_order) values
  ('Tour starts in 2 days', 'tour_start', -2,
   array(select id from public.roles where key in ('booking_staff', 'operations')), true, false,
   'Tour {tour_number} starts in 2 days. Confirm pickup details and driver. Send the guest a reminder.',
   E'Hello {guest_name}, your tour {tour_number} starts in 2 days! Your driver is {driver_name}. You can follow your tour here: {tracking_link}',
   true, 1),
  ('Final payment due', 'tour_end', -2,
   array(select id from public.roles where key = 'accountant'), true, false,
   'Final 50% payment is due on the last day of tour {tour_number}.',
   E'Hello {guest_name}, a friendly note that the final 50% payment for tour {tour_number} is due on the last day of the tour. Thank you!',
   false, 2),
  ('Quotation follow-up', 'quotation_sent', 2,
   '{}', false, true,
   'Follow up with {guest_name} about the quotation.',
   E'Hello {guest_name}, did you have a chance to look at your quotation? Happy to change anything you like: {quotation_link}',
   false, 3);

commit;
