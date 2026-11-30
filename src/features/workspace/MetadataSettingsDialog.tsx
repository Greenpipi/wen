import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Trash2, X } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { Select } from '@/components/ui/Select';
import { ColorField } from '@/components/ui/ColorField';
import { Tooltip } from '@/components/ui/Tooltip';
import { uuid } from '@/lib/crypto';
import {
  cloneConfig,
  type CustomFieldDef,
  type CustomFieldType,
  type MetadataConfig,
  type MetadataOption,
} from '@/lib/db/metadata';

const FIELD_TYPE_LABEL: Record<CustomFieldType, string> = {
  text: '文本',
  number: '数字',
  date: '日期',
  checkbox: '复选框',
  select: '下拉选项',
};

export function MetadataSettingsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { metadataConfig, saveMetadataConfig } = useWorkspace();
  const [draft, setDraft] = useState<MetadataConfig>(() => cloneConfig(metadataConfig));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setDraft(cloneConfig(metadataConfig));
  }, [open, metadataConfig]);

  if (!open) return null;

  function updateOption(group: 'labels' | 'statuses', index: number, patch: Partial<MetadataOption>) {
    setDraft((prev) => ({
      ...prev,
      [group]: prev[group].map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }));
  }

  function addOption(group: 'labels' | 'statuses') {
    setDraft((prev) => ({
      ...prev,
      [group]: [...prev[group], { value: uuid(), label: '', color: group === 'labels' ? '#c0605a' : '#8a8378' }],
    }));
  }

  function removeOption(group: 'labels' | 'statuses', index: number) {
    setDraft((prev) => ({ ...prev, [group]: prev[group].filter((_, i) => i !== index) }));
  }

  function updateField(index: number, patch: Partial<CustomFieldDef>) {
    setDraft((prev) => ({
      ...prev,
      customFields: prev.customFields.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }));
  }

  function addField() {
    setDraft((prev) => ({
      ...prev,
      customFields: [...prev.customFields, { id: uuid(), name: '', type: 'text' }],
    }));
  }

  function removeField(index: number) {
    setDraft((prev) => ({ ...prev, customFields: prev.customFields.filter((_, i) => i !== index) }));
  }

  async function handleSave() {
    setSaving(true);
    try {
      await saveMetadataConfig({
        labels: draft.labels.filter((item) => item.label.trim()),
        statuses: draft.statuses.filter((item) => item.label.trim()),
        customFields: draft.customFields
          .filter((item) => item.name.trim())
          .map((item) => ({ ...item, name: item.name.trim() })),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="flex max-h-[86vh] w-full max-w-[560px] flex-col rounded-xl border border-line bg-surface shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div>
            <div className="text-[13px] font-medium text-ink">元数据设置</div>
            <div className="mt-0.5 text-[11px] text-faint">为本作品定义标签、状态与自定义字段</div>
          </div>
          <Tooltip label="关闭">
            <button
              type="button"
              className="rounded p-0.5 text-faint hover:bg-black/5"
              onClick={onClose}
              aria-label="关闭"
            >
              <X size={15} />
            </button>
          </Tooltip>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <OptionSection
            title="标签"
            hint="每篇文档只能选一个，用于标记主线、支线等。"
            group="labels"
            items={draft.labels}
            onAdd={() => addOption('labels')}
            onRemove={(index) => removeOption('labels', index)}
            onChange={(index, patch) => updateOption('labels', index, patch)}
          />

          <OptionSection
            title="状态"
            hint="每篇文档只能选一个，用于追踪写作进度。"
            group="statuses"
            items={draft.statuses}
            onAdd={() => addOption('statuses')}
            onRemove={(index) => removeOption('statuses', index)}
            onChange={(index, patch) => updateOption('statuses', index, patch)}
          />

          <div className="mt-6 border-t border-line pt-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[12px] font-medium text-ink">自定义元数据字段</div>
                <div className="mt-0.5 text-[11px] text-faint">如「出场地点」「情绪值」「伏笔编号」。</div>
              </div>
              <button type="button" className="btn px-2 py-1 text-[11px]" onClick={addField}>
                <Plus size={12} /> 添加字段
              </button>
            </div>

            <div className="mt-3 space-y-2">
              {draft.customFields.length === 0 && (
                <p className="rounded-md border border-dashed border-line px-3 py-3 text-[11px] text-faint">
                  还没有自定义字段。
                </p>
              )}
              {draft.customFields.map((field, index) => (
                <div key={field.id} className="rounded-md border border-line bg-white px-2.5 py-2">
                  <div className="flex items-center gap-2">
                    <input
                      className="input h-8 min-w-0 flex-1 py-0 text-[12px]"
                      placeholder="字段名称"
                      value={field.name}
                      onChange={(event) => updateField(index, { name: event.target.value })}
                    />
                    <Select
                      className="w-[92px] shrink-0"
                      value={field.type}
                      options={(Object.keys(FIELD_TYPE_LABEL) as CustomFieldType[]).map((type) => ({
                        value: type,
                        label: FIELD_TYPE_LABEL[type],
                      }))}
                      onChange={(value) => updateField(index, { type: value as CustomFieldType })}
                      ariaLabel="字段类型"
                      zIndex={90}
                    />
                    <Tooltip label="删除字段">
                      <button
                        type="button"
                        className="shrink-0 rounded p-1 text-faint hover:bg-black/5 hover:text-danger"
                        aria-label="删除字段"
                        onClick={() => removeField(index)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </Tooltip>
                  </div>
                  {field.type === 'select' && (
                    <input
                      className="input mt-2 h-8 w-full py-0 text-[12px]"
                      placeholder="选项用逗号分隔，如：悲伤, 平静, 愤怒"
                      value={(field.options ?? []).join(', ')}
                      onChange={(event) =>
                        updateField(index, {
                          options: event.target.value
                            .split(/[,，]/)
                            .map((option) => option.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
          <button type="button" className="btn" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void handleSave()}>
            {saving ? '保存中…' : '保存设置'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function OptionSection({
  title,
  hint,
  group,
  items,
  onAdd,
  onRemove,
  onChange,
}: {
  title: string;
  hint: string;
  group: 'labels' | 'statuses';
  items: MetadataOption[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  onChange: (index: number, patch: Partial<MetadataOption>) => void;
}) {
  return (
    <div className="mt-5 first:mt-0">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[12px] font-medium text-ink">{title}</div>
          <div className="mt-0.5 text-[11px] text-faint">{hint}</div>
        </div>
        <button type="button" className="btn px-2 py-1 text-[11px]" onClick={onAdd}>
          <Plus size={12} /> 添加
        </button>
      </div>
      <div className="mt-2 space-y-1.5">
        {items.length === 0 && (
          <p className="rounded-md border border-dashed border-line px-3 py-2 text-[11px] text-faint">
            还没有{title}。
          </p>
        )}
        {items.map((item, index) => (
          <div key={`${group}-${item.value}-${index}`} className="flex items-center gap-2">
            <ColorField
              value={item.color}
              onChange={(color) => onChange(index, { color })}
              label={`${title}颜色`}
            />
            <input
              className="input h-8 min-w-0 flex-1 py-0 text-[12px]"
              placeholder={`${title}名称`}
              value={item.label}
              onChange={(event) => onChange(index, { label: event.target.value })}
            />
            <Tooltip label={`删除${title}`}>
              <button
                type="button"
                className="shrink-0 rounded p-1 text-faint hover:bg-black/5 hover:text-danger"
                aria-label={`删除${title}`}
                onClick={() => onRemove(index)}
              >
                <Trash2 size={13} />
              </button>
            </Tooltip>
          </div>
        ))}
      </div>
    </div>
  );
}
