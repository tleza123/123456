import React from 'react';
import { Plus } from 'lucide-react';
import type { Activity, ActivityType } from '../../types/activity';
import { Button } from '../ui/Button';
import { ActivityEditorCard } from './ActivityEditorCard';

export interface ActivitiesManagerProps {
  activities: Activity[];
  savedIds: Set<string>;
  editingActivityId: string;
  justAddedId: string;
  saveStatusText: string;
  onOpenChooser: () => void;
  onStartEditing: (id: string) => void;
  onUpdate: (index: number, patch: Partial<Activity>) => void;
  onChangeType: (index: number, nextType: ActivityType) => void;
  onToggleHide: (index: number) => void;
  onDuplicate: (index: number) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (index: number) => void;
  onCopyShareLink: (actId: string) => void;
  onOpenImageModal: (url: string, title: string) => void;
  onToast: (msg: string, type: 'loading' | 'success' | 'error') => void;
}

export const ActivitiesManager: React.FC<ActivitiesManagerProps> = ({
  activities,
  savedIds,
  editingActivityId,
  justAddedId,
  saveStatusText,
  onOpenChooser,
  onStartEditing,
  onUpdate,
  onChangeType,
  onToggleHide,
  onDuplicate,
  onMove,
  onRemove,
  onCopyShareLink,
  onOpenImageModal,
  onToast
}) => {
  const firstHiddenIdx = activities.findIndex(a => a && a.active === false);
  const hiddenCount = activities.filter(a => a && a.active === false).length;

  return (
    <div className="box">
      <div className="box-title">
        <span>รายการกิจกรรมทั้งหมดในระบบ</span>
        <div className="activity-toolbar">
          <Button
            type="button"
            variant="success"
            size="sm"
            icon={<Plus size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={onOpenChooser}
          >
            เพิ่มกิจกรรม
          </Button>
        </div>
      </div>

      <p id="activitySaveStatus" className="data-status" aria-live="polite">
        {saveStatusText}
      </p>

      <div id="activitiesContainer">
        {activities.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '1.875rem', color: '#64748b' }}>
            ยังไม่มีกิจกรรม
          </div>
        ) : (
          activities.map((act, index) => {
            const isHidden = act.active === false;
            const canMoveUp =
              index > 0 && (activities[index - 1].active !== false) === !isHidden;
            const canMoveDown =
              index < activities.length - 1 &&
              (activities[index + 1].active !== false) === !isHidden;
            const showDivider = firstHiddenIdx === index && hiddenCount > 0;

            return (
              <React.Fragment key={act.id || index}>
                {showDivider && (
                  <div className="activities-hidden-divider">
                    <span>กิจกรรมที่ซ่อนไว้</span>
                    <span>{hiddenCount} รายการ</span>
                  </div>
                )}
                <ActivityEditorCard
                  activity={act}
                  index={index}
                  isSaved={savedIds.has(act.id)}
                  isEditing={editingActivityId === act.id}
                  canMoveUp={canMoveUp}
                  canMoveDown={canMoveDown}
                  focusTitleOnMount={justAddedId === act.id}
                  onStartEditing={onStartEditing}
                  onUpdate={onUpdate}
                  onChangeType={onChangeType}
                  onToggleHide={onToggleHide}
                  onDuplicate={onDuplicate}
                  onMove={onMove}
                  onRemove={onRemove}
                  onCopyShareLink={onCopyShareLink}
                  onOpenImageModal={onOpenImageModal}
                  onToast={onToast}
                />
              </React.Fragment>
            );
          })
        )}
      </div>
    </div>
  );
};
