-- =========================================================
-- 0002 · 资料库云端同步补齐
-- 允许人物关系、版本快照、别名、计划项、番外关联、灵感使用记录
-- 与本地结构一致地同步到 Supabase。全部幂等，可重复执行。
-- =========================================================

-- ---------------------------------------------------------
-- 人物关系：本地以 label/category 描述关系，不强制引用关系类型
-- ---------------------------------------------------------
alter table relationships add column if not exists category_ct text;
alter table relationships add column if not exists is_directed boolean not null default true;
alter table relationships alter column type_id drop not null;

-- ---------------------------------------------------------
-- 文档版本快照：补充标题与元数据列（正文仍为密文）
-- ---------------------------------------------------------
alter table document_versions add column if not exists title_ct text;
alter table document_versions add column if not exists meta_ct text;

-- ---------------------------------------------------------
-- 项目关联（番外）：补 updated_at 便于增量拉取
-- ---------------------------------------------------------
alter table project_links add column if not exists updated_at timestamptz not null default now();

-- ---------------------------------------------------------
-- 索引
-- ---------------------------------------------------------
create index if not exists relationships_project_updated_idx
  on relationships (project_id, updated_at);
create index if not exists relationship_types_project_updated_idx
  on relationship_types (project_id, updated_at);
create index if not exists character_aliases_project_updated_idx
  on character_aliases (project_id, updated_at);
create index if not exists writing_plan_items_project_updated_idx
  on writing_plan_items (project_id, updated_at);
create index if not exists document_versions_project_created_idx
  on document_versions (project_id, created_at desc);
create index if not exists board_versions_project_created_idx
  on board_versions (project_id, created_at desc);
create index if not exists project_links_owner_idx
  on project_links (owner_id, created_at desc);
create index if not exists inspiration_usages_user_used_idx
  on inspiration_usages (user_id, used_at desc);

-- ---------------------------------------------------------
-- 确认 RLS 已启用（0001 已开启，这里做幂等兜底）
-- ---------------------------------------------------------
alter table relationships      enable row level security;
alter table document_versions  enable row level security;
alter table character_aliases  enable row level security;
alter table writing_plan_items enable row level security;
alter table project_links      enable row level security;
alter table board_versions     enable row level security;
alter table inspiration_usages enable row level security;
