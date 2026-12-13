-- DEMO ONLY. Sample team, fleet and guest cases at different stages, made through the
-- same database functions the app uses, so every timeline and notification is real.
-- The logins themselves (auth.users rows) are created by scripts/demo.mjs first.
\set ON_ERROR_STOP on
\set QUIET on

-- Team (ids match scripts/demo.mjs)
insert into workers(id, username, full_name, role_id, must_change_password, phone)
select v.id::uuid, v.username, v.full_name, r.id, false, v.phone
from (values
  ('d0000000-0000-0000-0000-000000000001', 'inshaf', 'Inshaf',          'admin',         '+94770000001'),
  ('d0000000-0000-0000-0000-000000000002', 'nimali', 'Nimali Fernando', 'booking_staff', '+94770000002'),
  ('d0000000-0000-0000-0000-000000000003', 'ruwan',  'Ruwan Silva',     'operations',    '+94770000003'),
  ('d0000000-0000-0000-0000-000000000004', 'dilani', 'Dilani Perera',   'accountant',    '+94770000004'),
  ('d0000000-0000-0000-0000-000000000005', 'kamal',  'Kamal Perera',    'driver',        '+94771234567')
) v(id, username, full_name, role_key, phone)
join roles r on r.key = v.role_key;

-- Fleet
insert into drivers(id, worker_id, full_name, phone, languages, status) values
  ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000005', 'Kamal Perera',  '+94771234567', '{English,German}', 'active'),
  ('e0000000-0000-0000-0000-000000000002', null,                                   'Pradeep Kumara', '+94779876543', '{English}',        'active');
insert into vehicles(id, vehicle_type_id, model, plate_number, seats, year)
select v.id::uuid, t.id, v.model, v.plate, v.seats, v.year
from (values
  ('f0000000-0000-0000-0000-000000000001', 'Van', 'Toyota KDH',   'CAB-1234', 9, 2019),
  ('f0000000-0000-0000-0000-000000000002', 'Car', 'Toyota Prius', 'CAR-5678', 3, 2021)
) v(id, type_name, model, plate, seats, year)
join vehicle_types t on t.name = v.type_name;
insert into vehicle_drivers(vehicle_id, driver_id, is_primary) values
  ('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', true),
  ('f0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000002', true);

-- ── Booking staff (Nimali) takes in five WhatsApp enquiries ─────────────────
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"d0000000-0000-0000-0000-000000000002"}';
insert into customers(id, full_name, whatsapp, email, country, source) values
  ('c0000000-0000-0000-0000-000000000001', 'Anna Schmidt', '+4915112345678', 'anna@example.com',  'Germany',   'website'),
  ('c0000000-0000-0000-0000-000000000002', 'Lucas Martin', '+33612345678',   null,                'France',    'whatsapp'),
  ('c0000000-0000-0000-0000-000000000003', 'Emma Wilson',  '+447700900123',  'emma@example.com',  'United Kingdom', 'tripadvisor'),
  ('c0000000-0000-0000-0000-000000000004', 'Sofia Rossi',  '+393401234567',  null,                'Italy',     'whatsapp'),
  ('c0000000-0000-0000-0000-000000000005', 'James Brown',  '+61412345678',   'james@example.com', 'Australia', 'referral'),
  ('c0000000-0000-0000-0000-000000000006', 'Noah Lee',     '+6591234567',    null,                'Singapore', 'whatsapp');
insert into leads(id, customer_id, trip_summary, expected_start, expected_end, passengers, first_message) values
  ('a0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', '5 days Cultural Triangle, couple', current_date + 2,  current_date + 6,  2, 'Hi! We land in Colombo soon and would love a private driver for 5 days.'),
  ('a0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000002', 'Classic 10 days with family',      current_date + 30, current_date + 39, 4, 'Bonjour, family of 4, 10 days in February. Can you send a plan?'),
  ('a0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000003', 'Hill country and beaches',         current_date + 45, current_date + 51, 2, 'Hello, looking for a driver for a week: Kandy, Ella and the south coast.'),
  ('a0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000004', 'Honeymoon, 7 days',                current_date + 20, current_date + 26, 2, 'Ciao! Honeymoon trip, we would like something relaxed.'),
  ('a0000000-0000-0000-0000-000000000005', 'c0000000-0000-0000-0000-000000000005', 'Hill country, train ride, safari', current_date + 14, current_date + 20, 3, 'G''day, 3 of us, want the Ella train and a safari.'),
  ('a0000000-0000-0000-0000-000000000006', 'c0000000-0000-0000-0000-000000000006', 'Weekend in Kandy',                 current_date + 9,  current_date + 10, 2, 'Hi, just 2 days in Kandy.');

-- Greetings sent for four of them (Emma stays in "New entry")
select move_lead_stage(id, 'greetings_itinerary', 'Greeting sent on WhatsApp')
from leads where id in ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002',
                        'a0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000005',
                        'a0000000-0000-0000-0000-000000000006');
commit;

-- Sofia's honeymoon is handed to Operations to check the driver
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"d0000000-0000-0000-0000-000000000002"}';
select handoff_lead('a0000000-0000-0000-0000-000000000004', (select id from roles where key = 'operations'), null,
                    'Please check if Kamal is free on these dates, then send back to me.', current_date + 1);
-- Noah decided not to travel
select move_lead_stage('a0000000-0000-0000-0000-000000000006', 'lost', null, 'Guest postponed the trip to next year');
commit;

-- ── Quotations ──────────────────────────────────────────────────────────────
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"d0000000-0000-0000-0000-000000000002"}';

-- Anna: Cultural Triangle, van + Kamal
insert into quotations(id, lead_id, tour_start, tour_end, passengers, vehicle_id, driver_id, total_price, currency, complimentary, greeting_text) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', current_date + 2, current_date + 6, 2,
   'f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 1200, 'EUR', '{"SIM card","Train ride"}',
   'Dear Anna, thank you for choosing Euro Asia. Here is the plan for your 5 days. Kamal will meet you at the airport.');
insert into quotation_stops(quotation_id, day_number, sort_order, place_id)
select 'b0000000-0000-0000-0000-000000000001', ts.day_number, ts.sort_order, ts.place_id
from template_stops ts join itinerary_templates t on t.id = ts.template_id where t.name = 'Cultural Triangle 5 days';
select send_quotation('b0000000-0000-0000-0000-000000000001');

-- Lucas: Classic 10 days, van + Kamal
insert into quotations(id, lead_id, tour_start, tour_end, passengers, vehicle_id, driver_id, total_price, currency, complimentary, greeting_text) values
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002', current_date + 30, current_date + 39, 4,
   'f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 2350, 'EUR', '{"SIM card"}',
   'Bonjour Lucas, here is a 10 day plan for your family. Happy to change anything.');
insert into quotation_stops(quotation_id, day_number, sort_order, place_id)
select 'b0000000-0000-0000-0000-000000000002', ts.day_number, ts.sort_order, ts.place_id
from template_stops ts join itinerary_templates t on t.id = ts.template_id where t.name = 'Classic Sri Lanka 10 days';
select send_quotation('b0000000-0000-0000-0000-000000000002');

-- James: Hill Country 7 days, car + Pradeep
insert into quotations(id, lead_id, tour_start, tour_end, passengers, vehicle_id, driver_id, total_price, currency, complimentary, greeting_text) values
  ('b0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000005', current_date + 14, current_date + 20, 3,
   'f0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000002', 980, 'USD', '{"Train ride"}',
   'Hi James, here is your hill country trip with the Ella train and a safari at Yala.');
insert into quotation_stops(quotation_id, day_number, sort_order, place_id)
select 'b0000000-0000-0000-0000-000000000003', ts.day_number, ts.sort_order, ts.place_id
from template_stops ts join itinerary_templates t on t.id = ts.template_id where t.name = 'Hill Country and South Coast 7 days';
select send_quotation('b0000000-0000-0000-0000-000000000003');
commit;

-- ── Guests open their links ─────────────────────────────────────────────────
select public_token as anna_tok from quotations where id = 'b0000000-0000-0000-0000-000000000001' \gset
select public_token as lucas_tok from quotations where id = 'b0000000-0000-0000-0000-000000000002' \gset
select public_token as james_tok from quotations where id = 'b0000000-0000-0000-0000-000000000003' \gset
begin;
set local role anon;
select quotation_mark_viewed(:'anna_tok'), quotation_mark_viewed(:'lucas_tok'), quotation_mark_viewed(:'james_tok');
-- Lucas asks a question (case moves to Inquiry)
select quotation_ask(:'lucas_tok', 'Can we add one night in Ella? And is a child seat possible?', 'Lucas');
-- Anna accepts (case moves to Confirmation)
select quotation_accept(:'anna_tok', 'Anna Schmidt');
commit;

-- ── Anna's booking ──────────────────────────────────────────────────────────
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"d0000000-0000-0000-0000-000000000002"}';
select confirm_booking('b0000000-0000-0000-0000-000000000001', 'Confirmed by Anna on WhatsApp');
commit;

begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"d0000000-0000-0000-0000-000000000003"}';
update confirmation_details
set flight_number = 'EK650', arrival_date = current_date + 2, arrival_time = '08:30',
    pickup_point = 'Bandaranaike Airport, arrivals hall', first_hotel = 'Jetwing Lake, Dambulla',
    passenger_names = '{"Anna Schmidt","Thomas Schmidt"}', special_requests = 'Vegetarian meals'
where booking_id = (select id from bookings where lead_id = 'a0000000-0000-0000-0000-000000000001');
select assign_booking((select id from bookings where lead_id = 'a0000000-0000-0000-0000-000000000001'),
                      'e0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001');
commit;

-- Anna paid the 50% advance by bank transfer; the accountant has not confirmed it yet
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"d0000000-0000-0000-0000-000000000002"}';
insert into payments(booking_id, type, amount, currency, method, received_by, note)
select id, 'first_50', 600, 'EUR', 'bank_transfer', 'Company account', 'Advance, reference AS-2611'
from bookings where lead_id = 'a0000000-0000-0000-0000-000000000001';
commit;

-- A driver invite link waiting to be used
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"d0000000-0000-0000-0000-000000000003"}';
insert into driver_invites(note) values ('For Sunil, new driver from Negombo');
commit;

-- Reminders for today
select generate_reminders(current_date, 'http://localhost:3000');
