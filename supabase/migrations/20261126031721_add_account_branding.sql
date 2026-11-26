alter table public.accounts
  add column brand_color text check (brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  add column logo_path text,
  add constraint account_logo_path_check check (
    logo_path ~ ('^' || id::text || '/[0-9a-f-]{36}[.](png|jpg|webp)$')
  );

create schema if not exists private;

create function private.can_manage_account_branding(target_account_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.users u
    join public.user_roles r on r.user_id = u.id
    where u.id = (select auth.uid())
      and u.account_id = target_account_id
      and u.user_type = 'account'
      and u.status = 'active'
      and r.role_code = 'admin'
  );
$$;

grant usage on schema private to authenticated;
revoke all on function private.can_manage_account_branding(uuid) from public, anon;
grant execute on function private.can_manage_account_branding(uuid) to authenticated;

grant select (id, account_name, brand_color, logo_path) on public.accounts to authenticated;
grant update (brand_color, logo_path) on public.accounts to authenticated;

create policy accounts_select_branding
on public.accounts for select to authenticated
using (
  status = 'active' and exists (
    select 1 from public.users u
    where u.id = (select auth.uid()) and u.account_id = accounts.id and u.status = 'active'
  )
);

create policy accounts_update_branding
on public.accounts for update to authenticated
using (status = 'active' and private.can_manage_account_branding(id))
with check (status = 'active' and private.can_manage_account_branding(id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('account-logos', 'account-logos', false, 786432, array['image/png', 'image/jpeg', 'image/webp']);

create policy account_logos_select
on storage.objects for select to authenticated
using (
  bucket_id = 'account-logos' and exists (
    select 1 from public.accounts a
    where a.id::text = split_part(objects.name, '/', 1)
      and (a.logo_path = objects.name or private.can_manage_account_branding(a.id))
  )
);

create policy account_logos_insert
on storage.objects for insert to authenticated
with check (
  bucket_id = 'account-logos'
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.](png|jpg|webp)$'
  and exists (
    select 1 from public.accounts a
    where a.id::text = split_part(objects.name, '/', 1)
      and private.can_manage_account_branding(a.id)
  )
);

create policy account_logos_delete
on storage.objects for delete to authenticated
using (
  bucket_id = 'account-logos' and exists (
    select 1 from public.accounts a
    where a.id::text = split_part(objects.name, '/', 1)
      and a.logo_path is distinct from objects.name
      and private.can_manage_account_branding(a.id)
  )
);
