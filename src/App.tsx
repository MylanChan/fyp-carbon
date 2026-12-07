import {
  BarChart3,
  Blocks,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Cpu,
  Lightbulb,
  Play,
  RotateCcw,
  StepForward,
  Wand2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BlocklyEditor,
  type BlocklyEditorHandle,
} from './blocks/BlocklyEditor';
import {
  type SerializedWorkspace,
  WORKSPACE_TEMPLATES,
} from './blocks/starterTemplates';
import { EmpiricalAnalysisView } from './components/EmpiricalAnalysisView';
import { LevelSelectorModal } from './components/LevelSelectorModal';
import { PCGWorkshopPanel } from './components/PCGWorkshopPanel';
import { ReplayInspectorPanel } from './components/ReplayInspectorPanel';
import { CAMPAIGN_LEVELS } from './core/levels/campaignLevels';
import { generatePCGLevel, type PCGConfig } from './core/pcg/wfcGenerator';
import type {
  Direction,
  ExecutionResult,
  LevelDefinition,
  WorldSnapshot,
} from './core/types';
import { runInSandbox } from './core/vm/sandboxRunner';
import { WorldSimulator } from './core/worldSimulator';
import { PhaserMazeCanvas } from './game/PhaserMazeCanvas';

type StudioMode = 'campaign' | 'pcg' | 'empirical';

const DIR_LABELS: Record<Direction, string> = {
  N: '北 N ↑',
  E: '東 E →',
  S: '南 S ↓',
  W: '西 W ←',
};

export function App() {
  const [mode, setMode] = useState<StudioMode>('campaign');
  const [currentLevel, setCurrentLevel] = useState<LevelDefinition>(
    CAMPAIGN_LEVELS[0]
  );
  const [completedLevelIds, setCompletedLevelIds] = useState<Set<string>>(
    () => new Set()
  );
  const [isLevelModalOpen, setIsLevelModalOpen] = useState(false);
  const [isGuideExpanded, setIsGuideExpanded] = useState(true);

  const [blockCount, setBlockCount] = useState(0);
  const [isExecuting, setIsExecuting] = useState(false);
  const [executionResult, setExecutionResult] =
    useState<ExecutionResult | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [isPlayingReplay, setIsPlayingReplay] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(2.5);
  const [animateStep, setAnimateStep] = useState(false);
  const [showWitnessRoute, setShowWitnessRoute] = useState(false);

  const editorRef = useRef<BlocklyEditorHandle | null>(null);
  // Save per-level workspace state so players don't lose work when browsing levels
  const savedWorkspacesRef = useRef<Map<string, SerializedWorkspace>>(
    new Map()
  );

  const initialWorldSnapshot: WorldSnapshot = useMemo(() => {
    const sim = new WorldSimulator(currentLevel);
    return sim.getSnapshot();
  }, [currentLevel]);

  const activeFrame =
    executionResult && executionResult.frames.length > 0
      ? executionResult.frames[
          Math.min(frameIndex, executionResult.frames.length - 1)
        ]
      : null;

  const displayedSnapshot = activeFrame
    ? activeFrame.world
    : initialWorldSnapshot;

  const highlightedBlockId = activeFrame
    ? activeFrame.blockId
    : executionResult?.errorBlockId ?? null;

  const effectiveIsPlaying =
    isPlayingReplay &&
    Boolean(executionResult) &&
    frameIndex < (executionResult?.frames.length ?? 1) - 1;

  // Replay playback timer
  useEffect(() => {
    if (!effectiveIsPlaying || !executionResult) return;
    const maxIdx = executionResult.frames.length - 1;
    const intervalMs = Math.max(25, Math.round(320 / playbackSpeed));
    const timer = window.setTimeout(() => {
      setAnimateStep(true);
      setFrameIndex((prev) => {
        const next = Math.min(maxIdx, prev + 1);
        if (next >= maxIdx) {
          setIsPlayingReplay(false);
        }
        return next;
      });
    }, intervalMs);

    return () => window.clearTimeout(timer);
  }, [effectiveIsPlaying, frameIndex, playbackSpeed, executionResult]);

  const persistCurrentWorkspace = useCallback(() => {
    if (!editorRef.current) return;
    savedWorkspacesRef.current.set(
      currentLevel.id,
      editorRef.current.saveSerialized()
    );
  }, [currentLevel.id]);

  const switchToLevel = useCallback(
    (nextLevel: LevelDefinition, loadStarterIfFresh = true) => {
      persistCurrentWorkspace();
      setIsPlayingReplay(false);
      setExecutionResult(null);
      setFrameIndex(0);
      setShowWitnessRoute(false);
      setCurrentLevel(nextLevel);

      const saved = savedWorkspacesRef.current.get(nextLevel.id);
      if (saved && editorRef.current) {
        editorRef.current.loadSerialized(saved);
      } else if (loadStarterIfFresh && editorRef.current) {
        const tplId = nextLevel.starterTemplateId ?? 'starter-tut-01';
        const starter = WORKSPACE_TEMPLATES[tplId];
        if (starter) {
          editorRef.current.loadSerialized(starter);
        } else {
          editorRef.current.clearToStartBlock();
        }
      }
    },
    [persistCurrentWorkspace]
  );

  const handleModeChange = (nextMode: StudioMode) => {
    setMode(nextMode);
    if (nextMode === 'pcg' && currentLevel.category !== 'pcg') {
      persistCurrentWorkspace();
      const generated = generatePCGLevel({
        seed: 'carbon-wfc-2026',
        width: 11,
        height: 11,
        difficulty: 'normal',
        missionType: 'reach_goal',
      });
      setIsPlayingReplay(false);
      setExecutionResult(null);
      setFrameIndex(0);
      setCurrentLevel(generated);
    } else if (nextMode === 'campaign' && currentLevel.category === 'pcg') {
      switchToLevel(CAMPAIGN_LEVELS[0], false);
    }
  };

  const handleGeneratePCG = (cfg: PCGConfig) => {
    const generated = generatePCGLevel(cfg);
    setIsPlayingReplay(false);
    setExecutionResult(null);
    setFrameIndex(0);
    setCurrentLevel(generated);
  };

  const handleExecute = async (startPausedStepMode = false) => {
    if (!editorRef.current || isExecuting) return;
    setIsPlayingReplay(false);
    setIsExecuting(true);
    const ast = editorRef.current.compileAST();

    try {
      const res = await runInSandbox(ast, currentLevel);
      setExecutionResult(res);
      if (res.passed) {
        setCompletedLevelIds((prev) => {
          const next = new Set(prev);
          next.add(currentLevel.id);
          return next;
        });
      }

      if (res.frames.length > 1) {
        if (startPausedStepMode) {
          setAnimateStep(false);
          setFrameIndex(1);
          setIsPlayingReplay(false);
        } else {
          setAnimateStep(true);
          setFrameIndex(0);
          setIsPlayingReplay(true);
        }
      } else {
        setFrameIndex(0);
      }
    } finally {
      setIsExecuting(false);
    }
  };

  const handleLoadReferenceSolution = () => {
    if (!editorRef.current) return;
    const refId =
      currentLevel.referenceTemplateId ??
      (currentLevel.missionType === 'collect_and_exit'
        ? 'algo-dfs'
        : 'algo-bfs');
    const tpl = WORKSPACE_TEMPLATES[refId] ?? WORKSPACE_TEMPLATES['algo-bfs'];
    if (tpl) {
      editorRef.current.loadSerialized(tpl);
      setExecutionResult(null);
      setFrameIndex(0);
      setIsPlayingReplay(false);
    }
  };

  const handleResetBlocks = () => {
    if (!editorRef.current) return;
    const starterId = currentLevel.starterTemplateId;
    if (starterId && WORKSPACE_TEMPLATES[starterId]) {
      editorRef.current.loadSerialized(WORKSPACE_TEMPLATES[starterId]);
    } else {
      editorRef.current.clearToStartBlock();
    }
    setExecutionResult(null);
    setFrameIndex(0);
    setIsPlayingReplay(false);
  };

  const handleResetWorldOnly = () => {
    setIsPlayingReplay(false);
    setAnimateStep(false);
    setFrameIndex(0);
  };

  const campaignIdx = CAMPAIGN_LEVELS.findIndex(
    (l) => l.id === currentLevel.id
  );
  const prevCampaignLevel =
    campaignIdx > 0 ? CAMPAIGN_LEVELS[campaignIdx - 1] : null;
  const nextCampaignLevel =
    campaignIdx >= 0 && campaignIdx < CAMPAIGN_LEVELS.length - 1
      ? CAMPAIGN_LEVELS[campaignIdx + 1]
      : null;

  const robot = displayedSnapshot.robot;
  const objectives = currentLevel.objectives;
  const crystalsMet = robot.crystalsCollected >= objectives.requiredCrystals;
  const beaconsMet =
    robot.activatedBeacons.length >= objectives.requiredBeaconCount;
  const goalMet =
    !objectives.reachGoal ||
    (robot.x === currentLevel.goal.x && robot.y === currentLevel.goal.y);

  return (
    <div className="app-shell">
      <header className="studio-topbar">
        <div className="brand-cluster">
          <div className="brand-logo-mark" aria-hidden="true">
            <Cpu size={18} />
          </div>
          <div className="brand-title-group">
            <h1>BlockLab</h1>
            <span className="brand-subtitle">
              積木編程迷宮 · 改進型 WFC 生成與演算法實證實驗室
            </span>
          </div>
        </div>

        <div className="level-nav-cluster">
          {mode === 'campaign' && (
            <button
              id="btn-prev-level"
              type="button"
              className="icon-btn"
              title="上一關"
              disabled={!prevCampaignLevel}
              onClick={() =>
                prevCampaignLevel && switchToLevel(prevCampaignLevel)
              }
            >
              <ChevronLeft size={16} />
            </button>
          )}

          <button
            id="btn-open-level-selector"
            type="button"
            className="level-picker-trigger"
            onClick={() => {
              if (mode === 'empirical') setMode('campaign');
              setIsLevelModalOpen(true);
            }}
          >
            <span className="lvl-pill-tag">{currentLevel.numberLabel}</span>
            <span>{currentLevel.title}</span>
            <ChevronDown size={15} />
          </button>

          {mode === 'campaign' && (
            <button
              id="btn-next-level"
              type="button"
              className="icon-btn"
              title="下一關"
              disabled={!nextCampaignLevel}
              onClick={() =>
                nextCampaignLevel && switchToLevel(nextCampaignLevel)
              }
            >
              <ChevronRight size={16} />
            </button>
          )}
        </div>

        <nav className="mode-tabs-nav" aria-label="實驗室功能模式切換">
          <button
            id="tab-mode-campaign"
            type="button"
            className={`mode-tab-btn ${mode === 'campaign' ? 'active' : ''}`}
            onClick={() => handleModeChange('campaign')}
          >
            <BookOpen size={15} />
            <span>闖關與教學</span>
          </button>
          <button
            id="tab-mode-pcg"
            type="button"
            className={`mode-tab-btn ${mode === 'pcg' ? 'active' : ''}`}
            onClick={() => handleModeChange('pcg')}
          >
            <Wand2 size={15} />
            <span>PCG 地圖工坊</span>
          </button>
          <button
            id="tab-mode-empirical"
            type="button"
            className={`mode-tab-btn ${mode === 'empirical' ? 'active' : ''}`}
            onClick={() => handleModeChange('empirical')}
          >
            <BarChart3 size={15} />
            <span>經驗複雜度分析</span>
          </button>
        </nav>
      </header>

      <main className="studio-main">
        {/* Keep Phaser + Blockly mounted when visiting Empirical Analysis so workspace blocks are preserved */}
        <div
          className={`split-workspace ${
            mode === 'empirical' ? 'hidden-keep-alive' : ''
          }`}
        >
          {/* Left Pane: Mission HUD + Phaser 2D Map + Replay & Variable Inspector */}
          <div className="left-simulation-pane">
            <div className="mission-hud-bar">
              <div className="hud-metrics-strip">
                <span className="hud-stat-chip">
                  位置 <strong>({robot.x}, {robot.y})</strong>
                </span>
                <span className="hud-stat-chip">
                  面向 <strong>{DIR_LABELS[robot.dir]}</strong>
                </span>
                <span
                  className={`hud-stat-chip ${
                    robot.energy <= 3 ? 'energy-low' : ''
                  }`}
                >
                  剩餘能量{' '}
                  <strong>
                    {robot.energy} / {objectives.maxEnergy} ⚡
                  </strong>
                </span>
                <span className="hud-stat-chip">
                  步數{' '}
                  <strong>
                    {robot.stepsTaken} / {objectives.maxSteps}
                  </strong>
                </span>
                {robot.keys.length > 0 && (
                  <span className="hud-stat-chip">
                    鑰匙{' '}
                    <strong>
                      {robot.keys
                        .map((k) => (k === 'amber' ? '琥珀' : '青色'))
                        .join('、')}
                    </strong>
                  </span>
                )}
              </div>

              <div className="objectives-checklist">
                {objectives.requiredCrystals > 0 && (
                  <span
                    className={`objective-pill ${crystalsMet ? 'done' : ''}`}
                  >
                    {crystalsMet ? (
                      <CheckCircle2 size={13} />
                    ) : (
                      <Circle size={13} />
                    )}
                    資料結晶 {robot.crystalsCollected} /{' '}
                    {objectives.requiredCrystals}
                  </span>
                )}
                {objectives.requiredBeaconCount > 0 && (
                  <span
                    className={`objective-pill ${beaconsMet ? 'done' : ''}`}
                  >
                    {beaconsMet ? (
                      <CheckCircle2 size={13} />
                    ) : (
                      <Circle size={13} />
                    )}
                    依序校準信標 {robot.activatedBeacons.length} /{' '}
                    {objectives.requiredBeaconCount}
                  </span>
                )}
                {objectives.reachGoal ? (
                  <span
                    className={`objective-pill ${
                      goalMet && crystalsMet && beaconsMet ? 'done' : ''
                    }`}
                  >
                    {goalMet && crystalsMet && beaconsMet ? (
                      <CheckCircle2 size={13} />
                    ) : (
                      <Circle size={13} />
                    )}
                    抵達終點 ({currentLevel.goal.x}, {currentLevel.goal.y})
                  </span>
                ) : (
                  <span
                    className={`objective-pill ${
                      crystalsMet && beaconsMet ? 'done' : ''
                    }`}
                  >
                    {crystalsMet && beaconsMet ? (
                      <CheckCircle2 size={13} />
                    ) : (
                      <Circle size={13} />
                    )}
                    全區域探勘（無固定終點）
                  </span>
                )}
              </div>
            </div>

            {executionResult && (
              <div
                id="execution-outcome-banner"
                className={`outcome-banner ${
                  executionResult.passed ? 'outcome-pass' : 'outcome-fail'
                }`}
              >
                <div>
                  <strong>
                    {executionResult.passed ? '任務完成：' : '未通關診斷：'}
                  </strong>{' '}
                  {executionResult.message}
                </div>
                <div className="outcome-actions">
                  {!executionResult.passed &&
                    executionResult.frames.length > 0 && (
                      <button
                        id="btn-jump-error-frame"
                        type="button"
                        className="mini-btn"
                        onClick={() => {
                          setIsPlayingReplay(false);
                          setAnimateStep(false);
                          setFrameIndex(executionResult.frames.length - 1);
                        }}
                      >
                        定位最後步驟
                      </button>
                    )}
                  {executionResult.passed && nextCampaignLevel && (
                    <button
                      id="btn-banner-next-level"
                      type="button"
                      className="mini-btn"
                      onClick={() => switchToLevel(nextCampaignLevel)}
                    >
                      下一關 →
                    </button>
                  )}
                </div>
              </div>
            )}

            <PhaserMazeCanvas
              level={currentLevel}
              snapshot={displayedSnapshot}
              animateStep={animateStep}
              showWitnessRoute={showWitnessRoute}
            />

            <ReplayInspectorPanel
              result={executionResult}
              currentFrameIndex={frameIndex}
              isPlaying={effectiveIsPlaying}
              playbackSpeed={playbackSpeed}
              onSelectFrame={(idx) => {
                setIsPlayingReplay(false);
                setAnimateStep(false);
                setFrameIndex(idx);
              }}
              onTogglePlay={() => {
                if (!executionResult) return;
                if (
                  !isPlayingReplay &&
                  frameIndex >= executionResult.frames.length - 1
                ) {
                  setFrameIndex(0);
                }
                setIsPlayingReplay((p) => !p);
              }}
              onStepPrev={() => {
                setIsPlayingReplay(false);
                setAnimateStep(false);
                setFrameIndex((p) => Math.max(0, p - 1));
              }}
              onStepNext={() => {
                if (!executionResult) return;
                setIsPlayingReplay(false);
                setAnimateStep(true);
                setFrameIndex((p) =>
                  Math.min(executionResult.frames.length - 1, p + 1)
                );
              }}
              onChangeSpeed={setPlaybackSpeed}
              onResetWorld={handleResetWorldOnly}
            />
          </div>

          {/* Right Pane: Action Toolbar + Tutorial Guide / PCG Workshop + Blockly Editor */}
          <div className="right-coding-pane">
            <div className="coding-toolbar">
              <div className="toolbar-left">
                <button
                  id="btn-run-program"
                  type="button"
                  className="primary-action-btn"
                  disabled={isExecuting}
                  onClick={() => handleExecute(false)}
                >
                  <Play size={15} />
                  <span>{isExecuting ? '沙盒執行中…' : '執行程式'}</span>
                </button>

                <button
                  id="btn-step-debug"
                  type="button"
                  className="secondary-btn"
                  disabled={isExecuting}
                  onClick={() => handleExecute(true)}
                  title="在隔離沙盒完成運算並停在第 1 步，方便逐步追蹤變數與積木"
                >
                  <StepForward size={15} />
                  <span>單步除錯</span>
                </button>
              </div>

              <div className="toolbar-right">
                <button
                  id="btn-load-reference"
                  type="button"
                  className="secondary-btn"
                  onClick={handleLoadReferenceSolution}
                  title="載入本關卡的教學示範積木解法"
                >
                  <Lightbulb size={14} />
                  <span>
                    {mode === 'pcg' ? '載入通用搜尋範本' : '載入示範解法'}
                  </span>
                </button>

                <button
                  id="btn-reset-blocks"
                  type="button"
                  className="secondary-btn"
                  onClick={handleResetBlocks}
                >
                  <RotateCcw size={14} />
                  <span>重設積木</span>
                </button>

                <span className="block-count-readout">
                  <Blocks size={13} style={{ verticalAlign: 'text-bottom' }} />{' '}
                  {blockCount} 塊積木
                </span>
              </div>
            </div>

            {mode === 'pcg' ? (
              <PCGWorkshopPanel
                currentLevel={currentLevel}
                showWitnessRoute={showWitnessRoute}
                onToggleWitnessRoute={() => setShowWitnessRoute((v) => !v)}
                onGenerateLevel={handleGeneratePCG}
              />
            ) : (
              currentLevel.tutorialGuide && (
                <div className="tutorial-guide-strip">
                  <div className="guide-top-row">
                    <span className="guide-concept-badge">
                      <BookOpen size={14} />
                      {currentLevel.tutorialGuide.concept}
                    </span>
                    <button
                      id="btn-toggle-guide"
                      type="button"
                      className="mini-btn"
                      onClick={() => setIsGuideExpanded((v) => !v)}
                    >
                      {isGuideExpanded ? (
                        <>
                          <ChevronUp size={13} /> 收合指引
                        </>
                      ) : (
                        <>
                          <ChevronDown size={13} /> 展開教學指引
                        </>
                      )}
                    </button>
                  </div>

                  {isGuideExpanded && (
                    <>
                      <p className="guide-summary">
                        {currentLevel.tutorialGuide.summary}
                      </p>
                      <ol className="guide-steps-list">
                        {currentLevel.tutorialGuide.steps.map((st, idx) => (
                          <li key={idx}>{st}</li>
                        ))}
                      </ol>
                      <div className="guide-strategy-note">
                        策略要點：{currentLevel.tutorialGuide.strategyNote}
                      </div>
                    </>
                  )}
                </div>
              )
            )}

            <div className="blockly-workspace-wrapper">
              <BlocklyEditor
                ref={editorRef}
                initialState={
                  WORKSPACE_TEMPLATES[
                    currentLevel.starterTemplateId ?? 'starter-tut-01'
                  ]
                }
                highlightedBlockId={highlightedBlockId}
                onWorkspaceChange={setBlockCount}
              />
            </div>
          </div>
        </div>

        {mode === 'empirical' && (
          <EmpiricalAnalysisView
            getCurrentWorkspaceAST={() =>
              editorRef.current
                ? editorRef.current.compileAST()
                : { functions: {}, main: [] }
            }
            onLoadTemplateToEditor={(tpl) => {
              editorRef.current?.loadSerialized(tpl);
              setMode('campaign');
            }}
          />
        )}
      </main>

      {isLevelModalOpen && (
        <LevelSelectorModal
          levels={CAMPAIGN_LEVELS}
          currentLevelId={currentLevel.id}
          completedIds={completedLevelIds}
          onSelectLevel={(lvl) => switchToLevel(lvl)}
          onClose={() => setIsLevelModalOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
