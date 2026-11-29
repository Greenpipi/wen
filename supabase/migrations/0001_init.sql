-- =========================================================
-- 闻 · 私有写作工作台 · 初始化
-- 仅存密文与结构字段；所有业务表开启 RLS，默认拒绝。
-- =========================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------
-- 作品
-- ---------------------------------------------------------
create table if not exists projects (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references auth.users(id) on delete cascade,
  title_ct          text not null,
  subtitle_ct       text,
  series_ct         text,
  kind              text not null default 'main'
                      check (kind in ('main','extra','collection')),
  parent_project_id uuid,
  extra_kind        text
                      check (extra_kind in ('parallel','background','side_story','crossover','other')),
  description_ct    text,
  settings_ct       text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  unique (id, owner_id),
  foreign key (parent_project_id, owner_id)
    references projects(id, owner_id) on delete set null (parent_project_id)
);

-- ---------------------------------------------------------
-- Binder 文档
-- ---------------------------------------------------------
create table if not exists documents (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  parent_id    uuid,
  type         text not null check (type in ('part','chapter','scene','note','research')),
  title_ct     text not null,
  content_ct   text,
  synopsis_ct  text,
  notes_ct     text,
  meta_ct      text,
  word_count   int not null default 0,
  sort_order   int not null default 0,
  version      int not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  unique (id, project_id),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade,
  foreign key (parent_id, project_id)
    references documents(id, project_id) on delete cascade
);

create table if not exists document_versions (
  id           uuid primary key default gen_random_uuid(),
  document_id  uuid not null references documents(id) on delete cascade,
  project_id   uuid not null,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  content_ct   text not null,
  word_count   int not null default 0,
  label_ct     text,
  created_at   timestamptz not null default now(),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade
);

-- ---------------------------------------------------------
-- 人物与地点
-- ---------------------------------------------------------
create table if not exists characters (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  name_ct      text not null,
  profile_ct   text,
  avatar_path  text,
  template_id  uuid,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  unique (id, project_id),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade
);

create table if not exists character_aliases (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  character_id uuid not null,
  alias_ct     text not null,
  kind_ct      text,
  is_primary   boolean not null default false,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (character_id, project_id)
    references characters(id, project_id) on delete cascade,
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade
);

create table if not exists locations (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  name_ct      text not null,
  profile_ct   text,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  unique (id, project_id),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade
);

-- ---------------------------------------------------------
-- 人物关系
-- ---------------------------------------------------------
create table if not exists relationship_types (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  label_ct     text not null,
  category_ct  text not null,
  style_ct     text,
  is_directed  boolean not null default true,
  sort_order   int not null default 0,
  is_builtin   boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, project_id),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade
);

create table if not exists relationships (
  id                 uuid primary key default gen_random_uuid(),
  project_id         uuid not null,
  owner_id           uuid not null references auth.users(id) on delete cascade,
  from_character_id  uuid not null,
  to_character_id    uuid not null,
  type_id            uuid not null,
  label_ct           text,
  notes_ct           text,
  metrics_ct         text,
  visibility_ct      text,
  story_time_ct      text,
  valid_from_doc_id  uuid,
  valid_to_doc_id    uuid,
  revealed_at_doc_id uuid,
  version            int not null default 1,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  check (from_character_id <> to_character_id),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade,
  foreign key (from_character_id, project_id)
    references characters(id, project_id) on delete cascade,
  foreign key (to_character_id, project_id)
    references characters(id, project_id) on delete cascade,
  foreign key (type_id, project_id)
    references relationship_types(id, project_id) on delete restrict,
  foreign key (valid_from_doc_id, project_id)
    references documents(id, project_id) on delete set null (valid_from_doc_id),
  foreign key (valid_to_doc_id, project_id)
    references documents(id, project_id) on delete set null (valid_to_doc_id),
  foreign key (revealed_at_doc_id, project_id)
    references documents(id, project_id) on delete set null (revealed_at_doc_id)
);

create table if not exists relationship_evidence (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null,
  owner_id        uuid not null references auth.users(id) on delete cascade,
  relationship_id uuid not null references relationships(id) on delete cascade,
  document_id     uuid not null references documents(id) on delete cascade,
  meta_ct         text not null,
  created_at      timestamptz not null default now(),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade
);

-- ---------------------------------------------------------
-- 手绘画板
-- ---------------------------------------------------------
create table if not exists boards (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  title_ct     text not null,
  kind         text not null default 'freeform'
                 check (kind in ('freeform','character_map','timeline')),
  scene_ct     text not null,
  version      int not null default 1,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  unique (id, project_id),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade
);

create table if not exists board_versions (
  id           uuid primary key default gen_random_uuid(),
  board_id     uuid not null references boards(id) on delete cascade,
  project_id   uuid not null,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  label_ct     text,
  scene_ct     text not null,
  created_at   timestamptz not null default now(),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade
);

create table if not exists board_assets (
  id           uuid primary key default gen_random_uuid(),
  board_id     uuid not null references boards(id) on delete cascade,
  project_id   uuid not null,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  storage_path text not null,
  mime         text not null,
  size_bytes   bigint not null,
  iv           text not null,
  created_at   timestamptz not null default now(),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade
);

create table if not exists board_bindings (
  id           uuid primary key default gen_random_uuid(),
  board_id     uuid not null references boards(id) on delete cascade,
  project_id   uuid not null,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  element_id   text not null,
  entity_type  text not null
                 check (entity_type in ('character','relationship','scene','location')),
  entity_id    uuid not null,
  created_at   timestamptz not null default now(),
  unique (board_id, element_id),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade
);

-- ---------------------------------------------------------
-- 番外与作品关联
-- ---------------------------------------------------------
create table if not exists project_links (
  id                 uuid primary key default gen_random_uuid(),
  project_id         uuid not null,
  target_project_id  uuid not null,
  owner_id           uuid not null references auth.users(id) on delete cascade,
  link_type          text not null check (link_type in ('story_time','document')),
  target_document_id uuid,
  story_time_ct      text,
  note_ct            text,
  created_at         timestamptz not null default now(),
  check (project_id <> target_project_id),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade,
  foreign key (target_project_id, owner_id)
    references projects(id, owner_id) on delete cascade,
  foreign key (target_document_id, target_project_id)
    references documents(id, project_id) on delete set null (target_document_id)
);

-- ---------------------------------------------------------
-- 伏笔 / 补丁 / 注释
-- ---------------------------------------------------------
create table if not exists annotations (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  document_id  uuid not null,
  kind         text not null
                 check (kind in ('note','patch','question','foreshadow_setup','foreshadow_payoff')),
  anchor_start int,
  anchor_end   int,
  quote_ct     text,
  prefix_ct    text,
  suffix_ct    text,
  body_ct      text,
  status       text not null default 'open' check (status in ('open','resolved','wontfix')),
  priority     text not null default 'medium' check (priority in ('low','medium','high')),
  meta_ct      text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  resolved_at  timestamptz,
  unique (id, project_id),
  foreign key (document_id, project_id)
    references documents(id, project_id) on delete cascade,
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade
);

create table if not exists foreshadows (
  id                         uuid primary key default gen_random_uuid(),
  project_id                 uuid not null,
  owner_id                   uuid not null references auth.users(id) on delete cascade,
  title_ct                   text not null,
  description_ct             text,
  status                     text not null default 'planted'
                               check (status in ('planted','paid_off','abandoned')),
  importance                 text not null default 'medium'
                               check (importance in ('low','medium','high')),
  setup_annotation_id        uuid,
  payoff_annotation_id       uuid,
  planned_payoff_document_id uuid,
  notes_ct                   text,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade,
  foreign key (setup_annotation_id, project_id)
    references annotations(id, project_id) on delete set null (setup_annotation_id),
  foreign key (payoff_annotation_id, project_id)
    references annotations(id, project_id) on delete set null (payoff_annotation_id),
  foreign key (planned_payoff_document_id, project_id)
    references documents(id, project_id) on delete set null (planned_payoff_document_id)
);

-- ---------------------------------------------------------
-- 人物模板与自定义词条
-- ---------------------------------------------------------
create table if not exists character_templates (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  name_ct      text not null,
  fields_ct    text not null,
  is_default   boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, project_id),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade
);

alter table characters
  drop constraint if exists characters_template_fk;
alter table characters
  add constraint characters_template_fk
  foreign key (template_id, project_id)
  references character_templates(id, project_id)
  on delete set null (template_id);

-- ---------------------------------------------------------
-- 写作计划与日志
-- ---------------------------------------------------------
create table if not exists writing_plans (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  title_ct     text not null,
  start_date   date,
  end_date     date,
  daily_target int,
  total_target int,
  status       text not null default 'active'
                 check (status in ('active','paused','done','archived')),
  meta_ct      text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, project_id),
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade
);

create table if not exists writing_plan_items (
  id           uuid primary key default gen_random_uuid(),
  plan_id      uuid not null,
  project_id   uuid not null,
  owner_id     uuid not null references auth.users(id) on delete cascade,
  document_id  uuid,
  title_ct     text not null,
  target_words int,
  due_date     date,
  status       text not null default 'planned'
                 check (status in ('planned','writing','done','skipped')),
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (plan_id, project_id)
    references writing_plans(id, project_id) on delete cascade,
  foreign key (project_id, owner_id)
    references projects(id, owner_id) on delete cascade,
  foreign key (document_id, project_id)
    references documents(id, project_id) on delete set null (document_id)
);

create table if not exists writing_logs (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  project_id   uuid not null,
  log_date     date not null,
  words_added  int not null default 0,
  words_total  int not null default 0,
  minutes      int,
  source       text not null default 'editor',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (user_id, project_id, log_date),
  foreign key (project_id, user_id)
    references projects(id, owner_id) on delete cascade
);

-- ---------------------------------------------------------
-- 灵感堆（用户级，可跨作品）
-- ---------------------------------------------------------
create table if not exists inspirations (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  title_ct      text not null,
  body_ct       text,
  status        text not null default 'active'
                  check (status in ('active','completed','archived')),
  captured_at   timestamptz not null default now(),
  story_time_ct text,
  completed_at  timestamptz,
  meta_ct       text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists inspiration_links (
  id             uuid primary key default gen_random_uuid(),
  inspiration_id uuid not null references inspirations(id) on delete cascade,
  user_id        uuid not null references auth.users(id) on delete cascade,
  target_type    text not null check (target_type in ('project','document','character')),
  target_id      uuid not null,
  note_ct        text,
  created_at     timestamptz not null default now(),
  unique (inspiration_id, target_type, target_id)
);

create table if not exists inspiration_usages (
  id             uuid primary key default gen_random_uuid(),
  inspiration_id uuid not null references inspirations(id) on delete cascade,
  user_id        uuid not null references auth.users(id) on delete cascade,
  project_id     uuid,
  document_id    uuid,
  used_at        timestamptz not null default now(),
  note_ct        text,
  foreign key (project_id) references projects(id) on delete set null,
  foreign key (document_id) references documents(id) on delete set null
);

-- ---------------------------------------------------------
-- 密钥与同步状态
-- ---------------------------------------------------------
create table if not exists key_material (
  user_id             uuid primary key references auth.users(id) on delete cascade,
  kdf                 text not null default 'argon2id',
  kdf_salt            text not null,
  kdf_params          jsonb not null,
  wrapped_mk          text not null,
  recovery_wrapped_mk text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table if not exists sync_state (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  device_id      text not null,
  last_pulled_at timestamptz,
  last_pushed_at timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (user_id, device_id)
);

-- ---------------------------------------------------------
-- 索引
-- ---------------------------------------------------------
create index if not exists documents_project_parent_idx
  on documents (project_id, parent_id, sort_order) where deleted_at is null;
create index if not exists documents_updated_idx
  on documents (project_id, updated_at);
create index if not exists characters_project_idx
  on characters (project_id) where deleted_at is null;
create index if not exists character_aliases_character_idx
  on character_aliases (character_id);
create index if not exists relationship_types_project_idx
  on relationship_types (project_id);
create index if not exists relationships_project_idx
  on relationships (project_id) where deleted_at is null;
create index if not exists relationships_from_idx
  on relationships (from_character_id) where deleted_at is null;
create index if not exists relationships_to_idx
  on relationships (to_character_id) where deleted_at is null;
create index if not exists relationships_type_idx
  on relationships (type_id);
create index if not exists relationships_range_idx
  on relationships (project_id, valid_from_doc_id, valid_to_doc_id);
create index if not exists relationship_evidence_rel_idx
  on relationship_evidence (relationship_id);
create index if not exists relationship_evidence_doc_idx
  on relationship_evidence (document_id);
create index if not exists boards_project_idx
  on boards (project_id) where deleted_at is null;
create index if not exists board_versions_board_idx
  on board_versions (board_id, created_at desc);
create index if not exists board_bindings_board_idx
  on board_bindings (board_id);
create index if not exists board_bindings_entity_idx
  on board_bindings (entity_type, entity_id);
create index if not exists project_links_project_idx
  on project_links (project_id);
create index if not exists project_links_target_idx
  on project_links (target_project_id);
create index if not exists annotations_document_idx
  on annotations (document_id) where status <> 'resolved';
create index if not exists annotations_project_kind_idx
  on annotations (project_id, kind, status);
create index if not exists foreshadows_project_status_idx
  on foreshadows (project_id, status);
create index if not exists character_templates_project_idx
  on character_templates (project_id);
create index if not exists characters_template_idx
  on characters (template_id);
create index if not exists writing_plans_project_idx
  on writing_plans (project_id, status);
create index if not exists writing_plan_items_plan_idx
  on writing_plan_items (plan_id, sort_order);
create index if not exists writing_logs_project_date_idx
  on writing_logs (project_id, log_date);
create index if not exists inspirations_user_status_time_idx
  on inspirations (user_id, status, captured_at desc);
create index if not exists inspiration_links_target_idx
  on inspiration_links (target_type, target_id);
create index if not exists inspiration_links_inspiration_idx
  on inspiration_links (inspiration_id);
create index if not exists inspiration_usages_inspiration_idx
  on inspiration_usages (inspiration_id);
create index if not exists inspiration_usages_document_idx
  on inspiration_usages (document_id);

-- ---------------------------------------------------------
-- RLS：默认拒绝，仅所有者可读写
-- ---------------------------------------------------------
alter table projects             enable row level security;
alter table documents            enable row level security;
alter table document_versions    enable row level security;
alter table characters           enable row level security;
alter table character_aliases    enable row level security;
alter table locations            enable row level security;
alter table relationship_types   enable row level security;
alter table relationships        enable row level security;
alter table relationship_evidence enable row level security;
alter table boards               enable row level security;
alter table board_versions       enable row level security;
alter table board_assets         enable row level security;
alter table board_bindings       enable row level security;
alter table project_links        enable row level security;
alter table annotations          enable row level security;
alter table foreshadows          enable row level security;
alter table character_templates  enable row level security;
alter table writing_plans        enable row level security;
alter table writing_plan_items   enable row level security;
alter table writing_logs         enable row level security;
alter table inspirations         enable row level security;
alter table inspiration_links    enable row level security;
alter table inspiration_usages   enable row level security;
alter table key_material         enable row level security;
alter table sync_state           enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array[
    'projects','documents','document_versions','characters','character_aliases',
    'locations','relationship_types','relationships','relationship_evidence',
    'boards','board_versions','board_assets','board_bindings','project_links',
    'annotations','foreshadows','character_templates','writing_plans','writing_plan_items'
  ]
  loop
    execute format('drop policy if exists %I on %I', t || '_owner_all', t);
    execute format(
      'create policy %I on %I for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())',
      t || '_owner_all', t
    );
  end loop;

  foreach t in array array[
    'writing_logs','inspirations','inspiration_links','inspiration_usages','key_material','sync_state'
  ]
  loop
    execute format('drop policy if exists %I on %I', t || '_owner_all', t);
    execute format(
      'create policy %I on %I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())',
      t || '_owner_all', t
    );
  end loop;
end $$;

-- 显式授权（Supabase 默认也会授权，这里写清楚）
grant usage on schema public to authenticated;
grant all on all tables in schema public to authenticated;

-- ---------------------------------------------------------
-- 私有 Storage 桶与策略
-- ---------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('board-assets', 'board-assets', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', false)
on conflict (id) do nothing;

drop policy if exists "board_assets_owner" on storage.objects;
create policy "board_assets_owner"
on storage.objects for all to authenticated
using (bucket_id = 'board-assets' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'board-assets' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars_owner" on storage.objects;
create policy "avatars_owner"
on storage.objects for all to authenticated
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
