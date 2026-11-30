import { db } from '@/lib/db';
import { decryptJson, encryptJson } from '@/lib/crypto';

/** 项目级元数据配置：标签、状态与自定义字段。全部按作品独立存储，加密后同步。 */

export interface MetadataOption {
  value: string;
  label: string;
  color: string;
}

export type CustomFieldType = 'text' | 'number' | 'date' | 'checkbox' | 'select';

export interface CustomFieldDef {
  id: string;
  name: string;
  type: CustomFieldType;
  options?: string[];
}

export interface MetadataConfig {
  labels: MetadataOption[];
  statuses: MetadataOption[];
  customFields: CustomFieldDef[];
}

export const DEFAULT_METADATA_CONFIG: MetadataConfig = {
  labels: [
    { value: 'main', label: '主线', color: '#c0605a' },
    { value: 'side', label: '支线', color: '#5c7f9a' },
    { value: 'foreshadow', label: '伏笔', color: '#5b8c6e' },
  ],
  statuses: [
    { value: 'idea', label: '构思中', color: '#8a8378' },
    { value: 'draft', label: '写作中', color: '#5c7f9a' },
    { value: 'revise', label: '修订中', color: '#a07a4a' },
    { value: 'done', label: '已完成', color: '#5c9a78' },
    { value: 'paused', label: '搁置', color: '#a8a29a' },
  ],
  customFields: [],
};

function settingsAad(projectId: string): string {
  return `projects:${projectId}:settings`;
}

function normalizeOptions(input: unknown): MetadataOption[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const result: MetadataOption[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Partial<MetadataOption>;
    const value = typeof raw.value === 'string' ? raw.value.trim() : '';
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push({
      value,
      label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : value,
      color: typeof raw.color === 'string' && raw.color ? raw.color : '#8a8378',
    });
  }
  return result;
}

function normalizeFields(input: unknown): CustomFieldDef[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const result: CustomFieldDef[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Partial<CustomFieldDef>;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!id || !name || seen.has(id)) continue;
    const type: CustomFieldType =
      raw.type === 'number' || raw.type === 'date' || raw.type === 'checkbox' || raw.type === 'select'
        ? raw.type
        : 'text';
    seen.add(id);
    const options = Array.isArray(raw.options)
      ? raw.options.filter((option): option is string => typeof option === 'string' && Boolean(option.trim())).map((option) => option.trim())
      : undefined;
    result.push({ id, name, type, ...(type === 'select' && options?.length ? { options } : {}) });
  }
  return result;
}

export function normalizeMetadataConfig(input: unknown): MetadataConfig {
  if (!input || typeof input !== 'object') return cloneConfig(DEFAULT_METADATA_CONFIG);
  const raw = input as Partial<MetadataConfig>;
  return {
    labels: Array.isArray(raw.labels) ? normalizeOptions(raw.labels) : cloneConfig(DEFAULT_METADATA_CONFIG).labels,
    statuses: Array.isArray(raw.statuses) ? normalizeOptions(raw.statuses) : cloneConfig(DEFAULT_METADATA_CONFIG).statuses,
    customFields: normalizeFields(raw.customFields),
  };
}

export function cloneConfig(config: MetadataConfig): MetadataConfig {
  return {
    labels: config.labels.map((item) => ({ ...item })),
    statuses: config.statuses.map((item) => ({ ...item })),
    customFields: config.customFields.map((item) => ({
      ...item,
      options: item.options ? [...item.options] : undefined,
    })),
  };
}

export async function loadMetadataConfig(key: CryptoKey, projectId: string): Promise<MetadataConfig> {
  const row = await db.projects.get(projectId);
  if (!row?.settings_ct) return cloneConfig(DEFAULT_METADATA_CONFIG);
  try {
    const parsed = await decryptJson<MetadataConfig>(key, row.settings_ct, settingsAad(projectId));
    return normalizeMetadataConfig(parsed);
  } catch {
    return cloneConfig(DEFAULT_METADATA_CONFIG);
  }
}

export async function saveMetadataConfig(
  key: CryptoKey,
  projectId: string,
  config: MetadataConfig,
): Promise<void> {
  const row = await db.projects.get(projectId);
  if (!row) throw new Error('作品不存在');
  const now = new Date().toISOString();
  await db.projects.put({
    ...row,
    settings_ct: await encryptJson(key, normalizeMetadataConfig(config), settingsAad(projectId)),
    updated_at: now,
    dirty: 1,
  });
}
