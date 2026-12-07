import { CheckCircle2, Compass, Trophy, X } from 'lucide-react';
import type { LevelDefinition } from '../core/types';

interface LevelSelectorModalProps {
  levels: LevelDefinition[];
  currentLevelId: string;
  completedIds: Set<string>;
  onSelectLevel: (level: LevelDefinition) => void;
  onClose: () => void;
}

export function LevelSelectorModal({
  levels,
  currentLevelId,
  completedIds,
  onSelectLevel,
  onClose,
}: LevelSelectorModalProps) {
  const tutorials = levels.filter((l) => l.category === 'tutorial');
  const challenges = levels.filter((l) => l.category === 'challenge');

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="選擇教學與挑戰關卡"
      onClick={onClose}
    >
      <div
        className="level-modal-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2>選擇教學與策略挑戰關卡</h2>
            <p>
              循序掌握條件、迴圈、變數、函式、基本資料結構，以及 BFS 與 DFS 兩大路徑搜尋策略。
            </p>
          </div>
          <button
            id="btn-close-level-modal"
            type="button"
            className="icon-btn"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-scroll-content">
          <div className="level-group-heading">
            <Compass size={16} />
            <span>核心程式概念與路徑搜尋教學（7 關）</span>
          </div>
          <div className="level-cards-grid">
            {tutorials.map((lvl) => {
              const isDone = completedIds.has(lvl.id);
              const isCurrent = lvl.id === currentLevelId;
              return (
                <button
                  key={lvl.id}
                  id={`level-card-${lvl.id}`}
                  type="button"
                  className={`level-select-card ${isCurrent ? 'current' : ''} ${
                    isDone ? 'completed' : ''
                  }`}
                  onClick={() => {
                    onSelectLevel(lvl);
                    onClose();
                  }}
                >
                  <div className="lvl-card-top">
                    <span className="lvl-num-badge">{lvl.numberLabel}</span>
                    {isDone && (
                      <span className="lvl-done-pill">
                        <CheckCircle2 size={13} /> 已通關
                      </span>
                    )}
                  </div>
                  <div className="lvl-card-title">{lvl.title}</div>
                  <div className="lvl-card-sub">{lvl.subtitle}</div>
                  <div className="lvl-tags-row">
                    {lvl.conceptTags.map((t) => (
                      <span key={t} className="concept-chip">
                        {t}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="level-group-heading">
            <Trophy size={16} />
            <span>多樣化任務與複合策略挑戰（3 關）</span>
          </div>
          <div className="level-cards-grid">
            {challenges.map((lvl) => {
              const isDone = completedIds.has(lvl.id);
              const isCurrent = lvl.id === currentLevelId;
              return (
                <button
                  key={lvl.id}
                  id={`level-card-${lvl.id}`}
                  type="button"
                  className={`level-select-card ${isCurrent ? 'current' : ''} ${
                    isDone ? 'completed' : ''
                  }`}
                  onClick={() => {
                    onSelectLevel(lvl);
                    onClose();
                  }}
                >
                  <div className="lvl-card-top">
                    <span className="lvl-num-badge challenge-badge">
                      {lvl.numberLabel}
                    </span>
                    {isDone && (
                      <span className="lvl-done-pill">
                        <CheckCircle2 size={13} /> 已通關
                      </span>
                    )}
                  </div>
                  <div className="lvl-card-title">{lvl.title}</div>
                  <div className="lvl-card-sub">{lvl.subtitle}</div>
                  <div className="lvl-tags-row">
                    {lvl.conceptTags.map((t) => (
                      <span key={t} className="concept-chip">
                        {t}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
