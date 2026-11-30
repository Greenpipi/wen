-- 客户端同步会写入 project_links.updated_at，补齐该列以保持与线上结构一致
alter table project_links
  add column if not exists updated_at timestamptz not null default now();
