-- التحكم في شكل القائمة والكبسولة ودايرة التسجيل (الإعدادات › الواجهة)
-- شغّله مرة واحدة في Supabase › SQL Editor. التعديل للمدير (admin) بس، والقراءة لكل المستخدمين.
create table if not exists public.ui_config (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.ui_config enable row level security;

drop policy if exists ui_config_read on public.ui_config;
create policy ui_config_read on public.ui_config
  for select to authenticated using (true);

drop policy if exists ui_config_ins on public.ui_config;
create policy ui_config_ins on public.ui_config
  for insert to authenticated
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

drop policy if exists ui_config_upd on public.ui_config;
create policy ui_config_upd on public.ui_config
  for update to authenticated
  using      (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

grant select, insert, update on public.ui_config to authenticated;
