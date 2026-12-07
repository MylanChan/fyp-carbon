import * as Blockly from 'blockly';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  Play,
} from 'lucide-react';
import { useState } from 'react';
import { compileWorkspaceToAST } from '../blocks/astCompiler';
import { initBlockLabBlocks } from '../blocks/blockDefinitions';
import {
  EMPIRICAL_ALGORITHM_PRESETS,
  type SerializedWorkspace,
  WORKSPACE_TEMPLATES,
} from '../blocks/starterTemplates';
import {
  type EmpiricalAnalysisReport,
  type GrowthTrendEstimate,
  runEmpiricalAnalysis,
  type ScalePointSummary,
} from '../core/analysis/empiricalAnalyzer';
import type { DifficultyTier, MissionType } from '../core/types';
import type { ProgramAST } from '../core/vm/astTypes';

interface EmpiricalAnalysisViewProps {
  getCurrentWorkspaceAST: () => ProgramAST;
  onLoadTemplateToEditor: (tpl: SerializedWorkspace) => void;
}

type SuiteProfile = 'standard' | 'thorough' | 'insufficient_demo';

function compilePresetAST(presetId: string): ProgramAST {
  initBlockLabBlocks();
  const tpl = WORKSPACE_TEMPLATES[presetId];
  if (!tpl) return { functions: {}, main: [] };
  const ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(tpl, ws);
  const ast = compileWorkspaceToAST(ws);
  ws.dispose();
  return ast;
}

function GrowthChartSvg({
  title,
  unitLabel,
  scales,
  modeMetric,
}: {
  title: string;
  unitLabel: string;
  scales: ScalePointSummary[];
  modeMetric: 'ops' | 'space';
}) {
  const W = 520;
  const H = 260;
  const PAD_L = 58;
  const PAD_R = 24;
  const PAD_T = 26;
  const PAD_B = 48;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const ns = scales.map((s) => s.meanWalkableCells);
  const minN = Math.min(...ns, 1);
  const maxN = Math.max(...ns, minN + 10);

  const allVals: number[] = [1];
  for (const s of scales) {
    if (modeMetric === 'ops') {
      allVals.push(s.worstOps, s.typicalOps, ...s.runs.map((r) => r.ops));
    } else {
      allVals.push(
        s.worstSpace,
        s.typicalSpace,
        ...s.runs.map((r) => r.peakSpace)
      );
    }
  }
  const maxY = Math.max(...allVals, 5) * 1.1;

  const xOf = (n: number) =>
    scales.length <= 1
      ? PAD_L + plotW / 2
      : PAD_L + ((n - minN) / Math.max(1, maxN - minN)) * plotW;

  const yOf = (v: number) => PAD_T + plotH - (v / maxY) * plotH;

  const typicalPts = scales.map((s) => ({
    x: xOf(s.meanWalkableCells),
    y: yOf(modeMetric === 'ops' ? s.typicalOps : s.typicalSpace),
    val: modeMetric === 'ops' ? s.typicalOps : s.typicalSpace,
  }));

  const worstPts = scales.map((s) => ({
    x: xOf(s.meanWalkableCells),
    y: yOf(modeMetric === 'ops' ? s.worstOps : s.worstSpace),
    val: modeMetric === 'ops' ? s.worstOps : s.worstSpace,
  }));

  // IQR shaded band polygon (P25 -> P75)
  const upperBand = scales.map(
    (s) =>
      `${xOf(s.meanWalkableCells)},${yOf(
        modeMetric === 'ops' ? s.p75Ops : s.p75Space
      )}`
  );
  const lowerBand = [...scales]
    .reverse()
    .map(
      (s) =>
        `${xOf(s.meanWalkableCells)},${yOf(
          modeMetric === 'ops' ? s.p25Ops : s.p25Space
        )}`
    );
  const bandPoints = [...upperBand, ...lowerBand].join(' ');

  const typicalPolyline = typicalPts.map((p) => `${p.x},${p.y}`).join(' ');
  const worstPolyline = worstPts.map((p) => `${p.x},${p.y}`).join(' ');

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxY * t));

  return (
    <div className="empirical-chart-box">
      <div className="chart-box-header">
        <h4>{title}</h4>
        <div className="chart-legend-inline">
          <span className="c-leg typical-leg">— 典型觀測 (中位數 P50)</span>
          <span className="c-leg worst-leg">-- 最差觀測 (最大值 Max)</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="growth-svg"
        role="img"
        aria-label={title}
      >
        {/* Horizontal reference lines */}
        {yTicks.map((tv, idx) => {
          const py = yOf(tv);
          return (
            <g key={idx}>
              <line
                x1={PAD_L}
                y1={py}
                x2={W - PAD_R}
                y2={py}
                stroke="#22303F"
                strokeWidth="1"
              />
              <text
                x={PAD_L - 8}
                y={py + 4}
                textAnchor="end"
                fill="#7D93A8"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {tv}
              </text>
            </g>
          );
        })}

        {/* IQR P25-P75 shaded band */}
        {scales.length >= 2 && (
          <polygon points={bandPoints} fill="rgba(56, 178, 172, 0.14)" />
        )}

        {/* Individual per-map run scatter points */}
        {scales.map((sc) =>
          sc.runs.map((run) => {
            const cx =
              xOf(sc.meanWalkableCells) +
              (run.mapIndex - (sc.runs.length - 1) / 2) * 3.2;
            const val = modeMetric === 'ops' ? run.ops : run.peakSpace;
            const cy = yOf(val);
            return run.passed ? (
              <circle
                key={`${sc.gridSize}-${run.mapIndex}`}
                cx={cx}
                cy={cy}
                r={3.2}
                fill={run.isAdversarial ? '#F6AD55' : '#4FD1C5'}
                fillOpacity={0.55}
              >
                <title>
                  {`${sc.label} (${run.seed}) · V=${run.walkableCells} · ${unitLabel}=${val}（通關）`}
                </title>
              </circle>
            ) : (
              <g key={`${sc.gridSize}-${run.mapIndex}`}>
                <line
                  x1={cx - 3}
                  y1={cy - 3}
                  x2={cx + 3}
                  y2={cy + 3}
                  stroke="#F87171"
                  strokeWidth="1.6"
                />
                <line
                  x1={cx + 3}
                  y1={cy - 3}
                  x2={cx - 3}
                  y2={cy + 3}
                  stroke="#F87171"
                  strokeWidth="1.6"
                />
                <title>
                  {`${sc.label} (${run.seed}) · 未通關/上限中止 · ${unitLabel}=${val}`}
                </title>
              </g>
            );
          })
        )}

        {/* Worst-case polyline */}
        {scales.length >= 2 && (
          <polyline
            fill="none"
            stroke="#F59E0B"
            strokeWidth="2.4"
            strokeDasharray="6 4"
            points={worstPolyline}
          />
        )}

        {/* Typical (Median) polyline */}
        {scales.length >= 2 && (
          <polyline
            fill="none"
            stroke="#38B2AC"
            strokeWidth="2.8"
            points={typicalPolyline}
          />
        )}

        {/* Scale vertices */}
        {worstPts.map((p, idx) => (
          <circle
            key={`w-${idx}`}
            cx={p.x}
            cy={p.y}
            r={4.2}
            fill="#131C26"
            stroke="#F59E0B"
            strokeWidth="2"
          />
        ))}
        {typicalPts.map((p, idx) => (
          <circle
            key={`t-${idx}`}
            cx={p.x}
            cy={p.y}
            r={4.5}
            fill="#38B2AC"
            stroke="#E6FFFA"
            strokeWidth="1.5"
          />
        ))}

        {/* X-axis ticks */}
        {scales.map((sc) => {
          const px = xOf(sc.meanWalkableCells);
          return (
            <g key={sc.gridSize}>
              <text
                x={px}
                y={H - 22}
                textAnchor="middle"
                fill="#C4D4E4"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {sc.label}
              </text>
              <text
                x={px}
                y={H - 8}
                textAnchor="middle"
                fill="#6F869D"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                N≈{Math.round(sc.meanWalkableCells)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function TrendVerdictCard({
  heading,
  variant,
  estimate,
}: {
  heading: string;
  variant: 'typical' | 'worst';
  estimate: GrowthTrendEstimate;
}) {
  const isInconclusive = estimate.status === 'inconclusive';
  return (
    <div
      className={`verdict-card ${
        isInconclusive ? 'verdict-inconclusive' : `verdict-${variant}`
      }`}
    >
      <div className="verdict-card-top">
        <span className="verdict-heading">{heading}</span>
        {isInconclusive ? (
          <span className="verdict-status-tag tag-warn">
            <AlertTriangle size={13} /> 證據不足
          </span>
        ) : (
          <span className="verdict-status-tag tag-ok">
            <CheckCircle2 size={13} /> 已判定
          </span>
        )}
      </div>
      <div className="verdict-class-title">{estimate.complexityLabel}</div>
      <div className="verdict-metrics-mini">
        {estimate.exponentAlpha !== null && (
          <span>冪律指數 α ≈ {estimate.exponentAlpha}</span>
        )}
        {estimate.rSquared !== null && <span>R² = {estimate.rSquared}</span>}
        {estimate.growthRatioFirstToLast !== null && (
          <span>首末規模倍率 {estimate.growthRatioFirstToLast}×</span>
        )}
      </div>
      <p className="verdict-reason">{estimate.reason}</p>
    </div>
  );
}

export function EmpiricalAnalysisView({
  getCurrentWorkspaceAST,
  onLoadTemplateToEditor,
}: EmpiricalAnalysisViewProps) {
  const [selectedAlgo, setSelectedAlgo] = useState('current-workspace');
  const [suiteProfile, setSuiteProfile] = useState<SuiteProfile>('standard');
  const [difficulty, setDifficulty] = useState<DifficultyTier>('normal');
  const [missionType, setMissionType] = useState<MissionType>('reach_goal');
  const [baseSeed, setBaseSeed] = useState('carbon-bench-2026');

  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [report, setReport] = useState<EmpiricalAnalysisReport | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRunAnalysis = async () => {
    setErrorMsg(null);
    const program =
      selectedAlgo === 'current-workspace'
        ? getCurrentWorkspaceAST()
        : compilePresetAST(selectedAlgo);

    if (
      program.main.length === 0 &&
      Object.keys(program.functions).length === 0
    ) {
      setErrorMsg(
        '目前積木工作區是空的！請先在積木編輯器組裝程式，或選擇一組對照演算法範本。'
      );
      return;
    }

    const gridSizes =
      suiteProfile === 'insufficient_demo'
        ? [7, 9]
        : [7, 9, 11, 13, 15, 17];
    const mapsPerScale =
      suiteProfile === 'thorough'
        ? 8
        : suiteProfile === 'insufficient_demo'
          ? 2
          : 5;

    setIsRunning(true);
    setProgress({ done: 0, total: gridSizes.length * mapsPerScale });
    try {
      const rep = await runEmpiricalAnalysis(
        program,
        {
          baseSeed: baseSeed.trim() || 'bench-seed',
          gridSizes,
          mapsPerScale,
          difficulty,
          missionType,
        },
        (done, total) => setProgress({ done, total })
      );
      setReport(rep);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '經驗分析執行發生錯誤');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <section
      className="empirical-analysis-container"
      id="empirical-analysis-view"
    >
      <div className="empirical-config-panel">
        <div className="emp-title-block">
          <div className="emp-title-row">
            <BarChart3 size={20} />
            <h2>經驗複雜度與資源成長分析 (Empirical Analysis)</h2>
          </div>
          <p>
            在多種輸入規模（可通行圖節點數 N = V）與多張同規則可比較 CG-WFC 地圖上隔離執行同一積木程式，量化「典型觀測 (Median P50)」與「最差觀測 (Max)」的操作量與空間成長，並在樣本或通關證據不足時嚴格標示「無法判定」。
          </p>
        </div>

        <div className="emp-form-grid">
          <div className="field-group">
            <label htmlFor="emp-algo-select">受測積木程式來源</label>
            <div className="algo-source-row">
              <select
                id="emp-algo-select"
                value={selectedAlgo}
                onChange={(e) => setSelectedAlgo(e.target.value)}
              >
                {EMPIRICAL_ALGORITHM_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              {selectedAlgo !== 'current-workspace' && (
                <button
                  id="btn-emp-load-to-editor"
                  type="button"
                  className="secondary-btn"
                  title="將此演算法載入積木工作區檢視或修改"
                  onClick={() => {
                    const tpl = WORKSPACE_TEMPLATES[selectedAlgo];
                    if (tpl) onLoadTemplateToEditor(tpl);
                  }}
                >
                  <Download size={14} />
                  <span>載入至編輯器</span>
                </button>
              )}
            </div>
            <span className="field-hint">
              {
                EMPIRICAL_ALGORITHM_PRESETS.find((p) => p.id === selectedAlgo)
                  ?.shortDesc
              }
            </span>
          </div>

          <div className="field-group">
            <label htmlFor="emp-suite-select">輸入規模與地圖樣本配置</label>
            <select
              id="emp-suite-select"
              value={suiteProfile}
              onChange={(e) => setSuiteProfile(e.target.value as SuiteProfile)}
            >
              <option value="standard">
                標準比較組：6 種規模 (7×7～17×17) × 每規模 5 張地圖 (30 次執行)
              </option>
              <option value="thorough">
                高信心比較組：6 種規模 (7×7～17×17) × 每規模 8 張地圖 (48 次執行)
              </option>
              <option value="insufficient_demo">
                證據不足對照組：僅 2 種規模 (7×7～9×9) × 2 張地圖 (檢驗無法判定保護)
              </option>
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="emp-difficulty-select">可比較地圖拓撲難度</label>
            <select
              id="emp-difficulty-select"
              value={difficulty}
              onChange={(e) =>
                setDifficulty(e.target.value as DifficultyTier)
              }
            >
              <option value="easy">入門 (Easy — 較少分支迴路)</option>
              <option value="normal">標準 (Normal — 含環狀迴路與死巷)</option>
              <option value="hard">進階 (Hard — 高分支度與深層對抗迷宮)</option>
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="emp-mission-select">統一測試任務規則</label>
            <select
              id="emp-mission-select"
              value={missionType}
              onChange={(e) => setMissionType(e.target.value as MissionType)}
            >
              <option value="reach_goal">終點導航 (Reach Goal)</option>
              <option value="energy_budget_route">
                能量預算最佳路徑 (含泥沼地形)
              </option>
              <option value="collect_and_exit">
                全區資料結晶蒐集 (Multi-Crystal)
              </option>
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="emp-seed-input">基準種子前綴</label>
            <input
              id="emp-seed-input"
              type="text"
              value={baseSeed}
              onChange={(e) => setBaseSeed(e.target.value)}
            />
          </div>

          <div className="field-group action-align-end">
            <button
              id="btn-run-empirical"
              type="button"
              className="primary-action-btn"
              disabled={isRunning}
              onClick={handleRunAnalysis}
            >
              {isRunning ? <Activity size={16} /> : <Play size={16} />}
              <span>
                {isRunning
                  ? `沙盒批次執行中 (${progress.done}/${progress.total})…`
                  : '啟動跨規模經驗分析'}
              </span>
            </button>
          </div>
        </div>

        {errorMsg && <div className="inline-error-msg">{errorMsg}</div>}
      </div>

      {report ? (
        <div className="empirical-results-body">
          <div className="narrative-banner">
            <strong>實驗綜合結論：</strong> {report.narrativeSummary}
          </div>

          <div className="verdicts-four-grid">
            <TrendVerdictCard
              heading="典型操作量成長 (Typical Ops)"
              variant="typical"
              estimate={report.typicalOpsTrend}
            />
            <TrendVerdictCard
              heading="最差操作量成長 (Worst-Case Ops)"
              variant="worst"
              estimate={report.worstOpsTrend}
            />
            <TrendVerdictCard
              heading="典型空間用量成長 (Typical Space)"
              variant="typical"
              estimate={report.typicalSpaceTrend}
            />
            <TrendVerdictCard
              heading="最差空間用量成長 (Worst-Case Space)"
              variant="worst"
              estimate={report.worstSpaceTrend}
            />
          </div>

          <div className="charts-two-col">
            <GrowthChartSvg
              title="操作量隨輸入規模成長曲線 (Operations vs N)"
              unitLabel="操作數"
              scales={report.scales}
              modeMetric="ops"
            />
            <GrowthChartSvg
              title="峰值空間用量隨輸入規模成長曲線 (Peak Space vs N)"
              unitLabel="空間單位"
              scales={report.scales}
              modeMetric="space"
            />
          </div>

          <div className="empirical-table-wrap">
            <table className="empirical-data-table">
              <thead>
                <tr>
                  <th>地圖尺寸</th>
                  <th>平均可通行格 N (V)</th>
                  <th>通關地圖數</th>
                  <th>典型操作量 (P50 / IQR)</th>
                  <th>最差操作量 (Max)</th>
                  <th>典型空間用量 (P50)</th>
                  <th>最差空間用量 (Max)</th>
                </tr>
              </thead>
              <tbody>
                {report.scales.map((sc) => (
                  <tr key={sc.gridSize}>
                    <td>
                      <strong>{sc.label}</strong>
                    </td>
                    <td>{sc.meanWalkableCells}</td>
                    <td>
                      <span
                        className={`pass-pill ${
                          sc.passRate >= 0.8
                            ? 'pass-high'
                            : sc.passRate >= 0.5
                              ? 'pass-mid'
                              : 'pass-low'
                        }`}
                      >
                        {sc.passCount} / {sc.mapCount} (
                        {Math.round(sc.passRate * 100)}%)
                      </span>
                    </td>
                    <td>
                      <strong>{sc.typicalOps}</strong>{' '}
                      <span className="iqr-sub">
                        [{sc.p25Ops}–{sc.p75Ops}]
                      </span>
                    </td>
                    <td className="worst-col">{sc.worstOps}</td>
                    <td>
                      <strong>{sc.typicalSpace}</strong>
                    </td>
                    <td className="worst-col">{sc.worstSpace}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="empirical-empty-state">
          <BarChart3 size={34} />
          <h3>準備進行跨規模演算法實證觀測</h3>
          <p>
            點擊上方「啟動跨規模經驗分析」，系統將在隔離沙盒中自動生成多組不同尺寸且結構可比較的驗證迷宮，繪製操作量與空間用量的典型（中位數）與最差（最大值）成長曲線。
          </p>
        </div>
      )}
    </section>
  );
}
