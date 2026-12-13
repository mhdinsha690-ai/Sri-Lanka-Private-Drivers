-- =====================================================================
--  DANGER: deletes every platform table, function, type and all data.
--  For a TEST project only. Then run schema.sql again.
--  Worker logins in Supabase Auth are NOT deleted (remove them in
--  Authentication > Users if you want a clean start).
-- =====================================================================
begin;

drop table if exists
  public.audit_log, public.notifications, public.reminders, public.reminder_rules,
  public.case_files, public.payments, public.confirmation_details, public.itinerary_change_requests,
  public.itinerary_items, public.booking_complimentary, public.bookings, public.quotation_stops,
  public.quotations, public.agreement_terms, public.driver_invites, public.vehicle_drivers,
  public.drivers, public.vehicles, public.vehicle_types, public.template_stops,
  public.itinerary_templates, public.places, public.message_templates, public.lead_events,
  public.leads, public.customers, public.counters, public.settings, public.login_attempts,
  public.workers, public.role_permissions, public.permissions, public.roles
cascade;

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (array[
      'gen_token', 'set_updated_at', 'stage_label', 'fill_placeholders', 'is_active_worker', 'is_admin',
      'has_permission', 'current_worker_role_id', 'my_permissions', 'next_counter', 'setting',
      'stage_owner_role', 'log_lead_event', 'notify_worker', 'notify_role', 'notify_role_key',
      'notify_lead_owner', '_apply_stage', 'workers_guard', 'leads_before_insert', 'leads_after_insert',
      'leads_before_update', 'lead_events_before_insert', 'vehicles_normalise', 'quotations_before_insert',
      'bookings_before_update', 'bookings_after_update', 'confirmation_before_update',
      'confirmation_after_update', 'itinerary_items_before', 'itinerary_items_after', 'payments_after',
      'payments_before_update', 'case_files_after_insert', 'audit_trigger', 'touch_last_login',
      'mark_password_changed', 'update_my_profile', 'move_lead_stage', 'handoff_lead', '_quotation_json',
      'get_quotation_doc', 'send_quotation', 'expire_quotation', '_booking_json', 'get_booking_doc',
      'confirm_booking', 'assign_booking', 'busy_resources', 'confirm_payment', 'handle_change_request',
      'report_summary', 'my_driver_id', '_amount_due', 'driver_my_tours', 'driver_tour',
      'driver_set_item_done', 'driver_update_item', 'driver_record_payment', 'get_public_quotation',
      'quotation_mark_viewed', 'quotation_accept', 'quotation_ask', 'quotation_decline',
      'get_public_tracking', 'tracking_request_change', 'get_driver_invite', 'submit_driver_form',
      'driver_invite_is_valid', '_create_reminders', 'generate_reminders', 'daily_maintenance',
      'update_reminder'
    ])
  loop
    execute 'drop function if exists ' || f.sig || ' cascade';
  end loop;
end $$;

drop type if exists
  public.lead_stage, public.brand_type, public.actor_type, public.place_category, public.vehicle_status,
  public.driver_status, public.quotation_status, public.booking_status, public.updater_type,
  public.payment_type, public.payment_method, public.reminder_anchor, public.reminder_status,
  public.change_request_status
cascade;

commit;
