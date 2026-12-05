-- Enable required extensions
create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";

-- Profiles table
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name varchar(255) not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Projects table
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name varchar(255) not null,
  description text,
  status varchar(32) default 'active' not null,
  color varchar(32) default '#3b82f6',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  constraint projects_id_owner_id_unique unique (id, owner_id)
);

-- Tasks table
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null,
  title varchar(255) not null,
  description text,
  status varchar(32) default 'open' not null,
  priority varchar(32) default 'medium' not null,
  due_date timestamp with time zone,
  position integer default 0 not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  completed_at timestamp with time zone,
  constraint fk_tasks_project foreign key (project_id, owner_id) references public.projects(id, owner_id) on delete cascade
);

-- Subtasks table
create table if not exists public.subtasks (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  title varchar(255) not null,
  is_completed boolean default false not null,
  position integer default 0 not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Indexes
create index if not exists profiles_id_idx on public.profiles(id);
create index if not exists projects_owner_id_idx on public.projects(owner_id);
create index if not exists tasks_owner_id_idx on public.tasks(owner_id);
create index if not exists tasks_project_id_idx on public.tasks(project_id);
create index if not exists tasks_status_idx on public.tasks(status);
create index if not exists tasks_due_date_idx on public.tasks(due_date);
create index if not exists subtasks_task_id_idx on public.subtasks(task_id);

-- Enable RLS on all tables
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.tasks enable row level security;
alter table public.subtasks enable row level security;

-- RLS Policies for Profiles
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles
  for update using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile" on public.profiles
  for insert with check (auth.uid() = id);

-- RLS Policies for Projects
drop policy if exists "Users can CRUD own projects" on public.projects;
create policy "Users can CRUD own projects" on public.projects
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- RLS Policies for Tasks
drop policy if exists "Users can CRUD own tasks" on public.tasks;
create policy "Users can CRUD own tasks" on public.tasks
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- RLS Policies for Subtasks (accessible only through tasks belonging to authenticated user)
drop policy if exists "Users can CRUD subtasks of own tasks" on public.subtasks;
create policy "Users can CRUD subtasks of own tasks" on public.subtasks
  for all using (
    exists (
      select 1 from public.tasks
      where public.tasks.id = public.subtasks.task_id
      and public.tasks.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.tasks
      where public.tasks.id = public.subtasks.task_id
      and public.tasks.owner_id = auth.uid()
    )
  );

-- Function to auto-update updated_at timestamps
create or replace function public.update_updated_at_column()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc'::text, now());
  return new;
end;
$$;

-- updated_at triggers for all tables
drop trigger if exists update_profiles_updated_at on public.profiles;
create trigger update_profiles_updated_at
  before update on public.profiles
  for each row execute function public.update_updated_at_column();

drop trigger if exists update_projects_updated_at on public.projects;
create trigger update_projects_updated_at
  before update on public.projects
  for each row execute function public.update_updated_at_column();

drop trigger if exists update_tasks_updated_at on public.tasks;
create trigger update_tasks_updated_at
  before update on public.tasks
  for each row execute function public.update_updated_at_column();

drop trigger if exists update_subtasks_updated_at on public.subtasks;
create trigger update_subtasks_updated_at
  before update on public.subtasks
  for each row execute function public.update_updated_at_column();

-- Profile creation trigger for new Supabase Auth users (idempotent)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', new.email, 'User'))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
