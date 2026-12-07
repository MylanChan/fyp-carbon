import {
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
} from 'lucide-react';
import type { ExecutionResult, TraceFrame } from '../core/types';

interface ReplayInspectorPanelProps {
  result: ExecutionResult | null;
  currentFrameIndex: number;
  isPlaying: boolean;
  playbackSpeed: number;
  onSelectFrame: (idx: number) => void;
  onTogglePlay: () => void;
  onStepPrev: () => void;
  onStepNext: () => void;
  onChangeSpeed: (speed: number) => void;
  onResetWorld: () => void;
}

const SPEEDS = [0.5, 1, 2.5, 6, 15];

const KIND_LABELS: Record<string, string> = {
  queue: '佇列 Queue (FIFO)',
  stack: '堆疊 Stack (LIFO)',
  set: '集合 Set',
  map: '字典 Map',
  list: '清單 List',
};

export function ReplayInspectorPanel({
  result,
  currentFrameIndex,
  isPlaying,
  playbackSpeed,
  onSelectFrame,
  onTogglePlay,
  onStepPrev,
  onStepNext,
  onChangeSpeed,
  onResetWorld,
}: ReplayInspectorPanelProps) {
  const frames = result?.frames ?? [];
  const maxIndex = Math.max(0, frames.length - 1);
  const clampedIdx = Math.min(currentFrameIndex, maxIndex);
  const activeFrame: TraceFrame | null =
    frames.length > 0 ? frames[clampedIdx] : null;

  return (
    <section
      className="replay-inspector-panel"
      aria-label="逐步回放與狀態檢視器"
    >
      <div className="replay-transport-bar">
        <div className="transport-buttons">
          <button
            id="btn-replay-first"
            type="button"
            className="icon-btn"
            title="跳至初始狀態"
            disabled={!result || clampedIdx === 0}
            onClick={() => onSelectFrame(0)}
          >
            <SkipBack size={15} />
          </button>
          <button
            id="btn-replay-prev"
            type="button"
            className="icon-btn"
            title="上一步"
            disabled={!result || clampedIdx === 0}
            onClick={onStepPrev}
          >
            <StepBack size={15} />
          </button>
          <button
            id="btn-replay-playpause"
            type="button"
            className="icon-btn primary-transport"
            title={isPlaying ? '暫停回放' : '自動播放回放'}
            disabled={!result || frames.length <= 1}
            onClick={onTogglePlay}
          >
            {isPlaying ? <Pause size={15} /> : <Play size={15} />}
            <span>{isPlaying ? '暫停' : '回放'}</span>
          </button>
          <button
            id="btn-replay-next"
            type="button"
            className="icon-btn"
            title="下一步（單步追蹤）"
            disabled={!result || clampedIdx >= maxIndex}
            onClick={onStepNext}
          >
            <StepForward size={15} />
          </button>
          <button
            id="btn-replay-last"
            type="button"
            className="icon-btn"
            title="跳至最後一步"
            disabled={!result || clampedIdx >= maxIndex}
            onClick={() => onSelectFrame(maxIndex)}
          >
            <SkipForward size={15} />
          </button>
          <button
            id="btn-replay-reset"
            type="button"
            className="icon-btn"
            title="重設地圖狀態"
            onClick={onResetWorld}
          >
            <RotateCcw size={14} />
          </button>
        </div>

        <div className="timeline-slider-group">
          <input
            id="replay-timeline-slider"
            type="range"
            min={0}
            max={maxIndex}
            value={clampedIdx}
            disabled={!result || frames.length <= 1}
            onChange={(e) => onSelectFrame(Number(e.target.value))}
          />
          <span className="frame-counter-mono">
            步驟 {clampedIdx} / {maxIndex}
          </span>
        </div>

        <div className="speed-selector">
          {SPEEDS.map((sp) => (
            <button
              key={sp}
              id={`btn-speed-${sp}`}
              type="button"
              className={`speed-pill ${playbackSpeed === sp ? 'active' : ''}`}
              onClick={() => onChangeSpeed(sp)}
            >
              {sp}x
            </button>
          ))}
        </div>
      </div>

      {activeFrame ? (
        <div className="inspector-grid">
          <div className="trace-step-card">
            <div className="trace-step-header">
              <span className="step-badge">沙盒追蹤紀錄</span>
              <span className="telemetry-inline">
                操作量 <strong>{activeFrame.opCount}</strong> · 空間{' '}
                <strong>{activeFrame.spaceUsed}</strong>（峰值{' '}
                <strong>{activeFrame.peakSpaceUsed}</strong>）· 堆疊深度{' '}
                <strong>{activeFrame.callDepth}</strong>
              </span>
            </div>
            <div className="trace-action-desc">{activeFrame.actionLabel}</div>
          </div>

          <div className="variables-structures-row">
            <div className="inspector-subbox">
              <div className="subbox-title">呼叫堆疊與變數狀態</div>
              <div className="scopes-list">
                {activeFrame.scopes.map((sc, idx) => {
                  const entries = Object.entries(sc.variables);
                  return (
                    <div key={`${sc.frameName}-${idx}`} className="scope-item">
                      <span className="scope-frame-tag">{sc.frameName}</span>
                      {entries.length === 0 ? (
                        <span className="muted-empty">尚無區域變數</span>
                      ) : (
                        <div className="var-chip-wrap">
                          {entries.map(([k, v]) => (
                            <span key={k} className="var-kv-chip">
                              <code>{k}</code> = <strong>{v}</strong>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="inspector-subbox">
              <div className="subbox-title">資料結構即時內容</div>
              {activeFrame.collections.length === 0 ? (
                <div className="muted-empty">
                  目前尚未使用佇列、堆疊、集合、字典或清單
                </div>
              ) : (
                <div className="collections-list">
                  {activeFrame.collections.map((col) => (
                    <div key={col.name} className="collection-row">
                      <div className="collection-head">
                        <code>{col.name}</code>
                        <span className="ds-kind-tag">
                          {KIND_LABELS[col.kind] ?? col.kind} · {col.size} 項
                        </span>
                      </div>
                      <div className="collection-items-strip">
                        {col.preview.length === 0 ? (
                          <span className="muted-empty">[ 空 ]</span>
                        ) : (
                          col.preview.map((item, i) => (
                            <span
                              key={`${col.name}-${i}`}
                              className={`ds-elem-chip ${
                                (col.kind === 'queue' && i === 0) ||
                                (col.kind === 'stack' &&
                                  i === col.preview.length - 1)
                                  ? 'ds-head-active'
                                  : ''
                              }`}
                            >
                              {item}
                            </span>
                          ))
                        )}
                        {col.size > col.preview.length && (
                          <span className="muted-empty">
                            …另有 {col.size - col.preview.length} 項
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="replay-placeholder">
          點擊右上方「執行程式」，系統將於隔離 Web Worker 沙盒內執行積木，並在此開放逐步回放、變數檢視與積木同步高亮。
        </div>
      )}
    </section>
  );
}
