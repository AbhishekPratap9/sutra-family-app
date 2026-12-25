-- Table privileges for the API roles. Row level security still decides which
-- rows a signed-in user sees; without these grants every query is refused with
-- "permission denied" on projects that do not grant new tables automatically.
-- `anon` gets nothing: the app never reads the database signed out.

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on
  public.families,
  public.family_members,
  public.interactions,
  public.memory_facts,
  public.push_subscriptions,
  public.scheduled_nudges
to authenticated, service_role;

-- Server webhooks only; row level security has no policy for end users.
grant select, insert, delete on public.webhook_events to service_role;

grant execute on function public.is_family_member(uuid) to authenticated, service_role;
