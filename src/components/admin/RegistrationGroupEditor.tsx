import React from 'react';
import { EyeOff, ListOrdered, Plus, Shuffle, Lock, Trash2 } from 'lucide-react';
import { registration } from '../../lib/registration';
import type {
  Activity,
  RegistrationGroupConfig,
  RegistrationGroupDisplay,
  RegistrationGroupMode,
  RegistrationShape
} from '../../types/activity';
import { IconButton } from '../ui/IconButton';
import { Button } from '../ui/Button';
import { VisualSelect } from '../ui/VisualSelect';

const SHAPE_OPTIONS: Array<{ value: RegistrationShape; label: string }> = [
  { value: 'heart', label: 'หัวใจ' },
  { value: 'star', label: 'ดาว' },
  { value: 'circle', label: 'วงกลม' },
  { value: 'square', label: 'สี่เหลี่ยม' },
  { value: 'triangle', label: 'สามเหลี่ยม' },
  { value: 'diamond', label: 'ข้าวหลามตัด' }
];

export const RegistrationShapeSvg: React.FC<{
  shape?: RegistrationShape;
  color?: string;
  size?: number;
}> = ({ shape = 'heart', color = '#133e87', size = 20 }) => {
  const safeColor = /^#[0-9a-f]{6}$/i.test(String(color || '')) ? String(color) : '#133e87';
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={safeColor}
      aria-hidden="true"
      style={{ verticalAlign: 'middle', flexShrink: 0 }}
    >
      {shape === 'heart' && (
        <path d="M12 21s-7.5-4.6-9.6-9.2C1 8.6 3 5 6.5 5c2 0 3.5 1.1 5.5 3.2C14 6.1 15.5 5 17.5 5 21 5 23 8.6 21.6 11.8 19.5 16.4 12 21 12 21z" />
      )}
      {shape === 'star' && (
        <path d="M12 2.5l2.9 6.2 6.6.7-5 4.5 1.4 6.6L12 17.2l-5.9 3.3 1.4-6.6-5-4.5 6.6-.7z" />
      )}
      {shape === 'circle' && <circle cx="12" cy="12" r="9" />}
      {shape === 'square' && <rect x="3.5" y="3.5" width="17" height="17" rx="3" />}
      {shape === 'triangle' && <path d="M12 3l9.5 17h-19z" />}
      {shape === 'diamond' && <path d="M12 2.5l9 9.5-9 9.5-9-9.5z" />}
    </svg>
  );
};

export interface RegistrationGroupEditorProps {
  activity: Activity;
  activityIndex: number;
  onChange: (patch: Partial<Activity>) => void;
}

export const RegistrationGroupEditor: React.FC<RegistrationGroupEditorProps> = ({
  activity,
  activityIndex,
  onChange
}) => {
  const groups: RegistrationGroupConfig[] = Array.isArray(activity.regGroups)
    ? activity.regGroups
    : [];
  const mode: RegistrationGroupMode =
    activity.regGroupMode === 'sequential' || activity.regGroupMode === 'locked'
      ? activity.regGroupMode
      : 'random';
  const display: RegistrationGroupDisplay =
    activity.regGroupDisplay === 'icon' ||
    activity.regGroupDisplay === 'text' ||
    activity.regGroupDisplay === 'hidden'
      ? activity.regGroupDisplay
      : 'both';
  const isTextOnly = display === 'text';

  const updateGroup = (gIdx: number, patch: Partial<RegistrationGroupConfig>) => {
    const next = groups.map((g, i) => (i === gIdx ? { ...g, ...patch } : g));
    onChange({ regGroups: next });
  };

  const addGroup = () => {
    const palette = [
      '#dc2626',
      '#2563eb',
      '#16a34a',
      '#d97706',
      '#7c3aed',
      '#db2777',
      '#0891b2',
      '#ea580c'
    ];
    const nextColor = palette[groups.length % palette.length];
    onChange({
      regGroups: [...groups, { name: '', shape: 'heart', color: nextColor, lockedIds: [] }]
    });
  };

  const removeGroup = (gIdx: number) => {
    if (groups.length <= 1) return;
    onChange({ regGroups: groups.filter((_, i) => i !== gIdx) });
  };

  return (
    <div className="reg-group-editor">
      <div className="field-row">
        <div>
          <label htmlFor={`reg-group-mode-${activityIndex}`}>รูปแบบการจับกลุ่ม</label>
          <VisualSelect<RegistrationGroupMode>
            id={`reg-group-mode-${activityIndex}`}
            mode="dropdown"
            value={mode}
            onChange={val => onChange({ regGroupMode: val })}
            options={[
              {
                value: 'random',
                label: 'สุ่มกลุ่มแบบสมดุล',
                preview: <Shuffle size={16} strokeWidth={1.75} aria-hidden="true" />
              },
              {
                value: 'sequential',
                label: 'เรียงสลับกลุ่มตามลำดับ',
                preview: <ListOrdered size={16} strokeWidth={1.75} aria-hidden="true" />
              },
              {
                value: 'locked',
                label: 'ล็อกตามรหัสนักศึกษาเท่านั้น',
                preview: <Lock size={16} strokeWidth={1.75} aria-hidden="true" />
              }
            ]}
          />
        </div>
        <div>
          <label htmlFor={`reg-group-display-${activityIndex}`}>การแสดงผลกลุ่มให้นักศึกษา</label>
          <VisualSelect<RegistrationGroupDisplay>
            id={`reg-group-display-${activityIndex}`}
            mode="dropdown"
            value={display}
            onChange={val => onChange({ regGroupDisplay: val })}
            options={[
              {
                value: 'both',
                label: 'สัญลักษณ์และข้อความ',
                preview: (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                    <RegistrationShapeSvg shape="heart" color="#dc2626" size={14} />
                    <span>Ab</span>
                  </span>
                )
              },
              {
                value: 'icon',
                label: 'เฉพาะสัญลักษณ์',
                preview: <RegistrationShapeSvg shape="heart" color="#dc2626" size={15} />
              },
              {
                value: 'text',
                label: 'เฉพาะชื่อกลุ่ม',
                preview: <span>Ab</span>
              },
              {
                value: 'hidden',
                label: 'ซ่อนไว้ก่อน',
                preview: <EyeOff size={16} strokeWidth={1.75} aria-hidden="true" />
              }
            ]}
          />
        </div>
      </div>

      {groups.map((g, gIdx) => {
        const safeShape: RegistrationShape =
          g?.shape && registration.shapes[g.shape] ? g.shape : 'heart';
        const safeColor =
          g?.color && /^#[0-9a-f]{6}$/i.test(g.color) ? g.color : '#dc2626';
        const safeName = g?.name || '';
        const lockedText = Array.isArray(g?.lockedIds)
          ? g.lockedIds.join(', ')
          : String(g?.lockedIds ?? '');

        return (
          <div key={gIdx} className="reg-group-card">
            <div className="reg-group-main">
              {!isTextOnly && (
                <span
                  id={`reg-group-icon-${activityIndex}-${gIdx}`}
                  className="reg-group-icon-preview"
                >
                  <RegistrationShapeSvg shape={safeShape} color={safeColor} size={24} />
                </span>
              )}

              <input
                type="text"
                className="reg-group-name"
                aria-label={`ชื่อกลุ่มที่ ${gIdx + 1}`}
                value={safeName}
                placeholder={display === 'icon' ? 'ชื่ออ้างอิงหลังบ้าน' : 'ชื่อกลุ่ม'}
                onChange={e => updateGroup(gIdx, { name: e.target.value })}
              />

              {!isTextOnly && (
                <>
                  <VisualSelect<RegistrationShape>
                    mode="dropdown"
                    className="reg-group-shape"
                    value={safeShape}
                    onChange={val => updateGroup(gIdx, { shape: val })}
                    options={SHAPE_OPTIONS.map(opt => ({
                      value: opt.value,
                      label: opt.label,
                      preview: (
                        <RegistrationShapeSvg shape={opt.value} color={safeColor} size={16} />
                      )
                    }))}
                  />
                  <input
                    type="color"
                    className="reg-group-color"
                    aria-label={`สีกลุ่มที่ ${gIdx + 1}`}
                    value={safeColor}
                    onChange={e => updateGroup(gIdx, { color: e.target.value })}
                  />
                </>
              )}

              <IconButton
                variant="danger"
                aria-label={`ลบกลุ่มที่ ${gIdx + 1}`}
                title="ลบ"
                disabled={groups.length <= 1}
                onClick={() => removeGroup(gIdx)}
              >
                <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
              </IconButton>
            </div>

            <input
              type="text"
              className="reg-group-locked"
              aria-label={`รหัสนักศึกษาที่ล็อกเข้ากลุ่มที่ ${gIdx + 1}`}
              value={lockedText}
              placeholder="ล็อกรหัสนักศึกษา คั่นด้วยจุลภาค"
              onChange={e => updateGroup(gIdx, { lockedIds: e.target.value })}
            />
          </div>
        );
      })}

      <Button
        type="button"
        variant="secondary"
        size="sm"
        style={{ marginTop: '0.5rem' }}
        icon={<Plus size={16} strokeWidth={1.75} aria-hidden="true" />}
        onClick={addGroup}
      >
        เพิ่มกลุ่ม
      </Button>
    </div>
  );
};
