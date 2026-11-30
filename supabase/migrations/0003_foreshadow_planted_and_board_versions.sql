-- =========================================================
-- 0003 · 伏笔埋设章 + 画板历史同步补齐
-- 幂等，可重复执行。
-- =========================================================

-- 伏笔记录「埋设章节」，与「计划回收章节」一起在时间线上展示
alter table foreshadows add column if not exists planted_document_id uuid;

-- 画板历史快照随作品同步：按项目/所有者查询
create index if not exists board_versions_project_owner_idx
  on board_versions (project_id, owner_id, created_at desc);
