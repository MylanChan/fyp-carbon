import { CheckCircle2, Copy, Dices, Eye, Sparkles } from 'lucide-react';
import { useState } from 'react';
import {
  formatPCGRecipe,
  type PCGConfig,
  parsePCGRecipe,
} from '../core/pcg/wfcGenerator';
import type {
  DifficultyTier,
  LevelDefinition,
  MissionType,
} from '../core/types';

interface PCGWorkshopPanelProps {
  currentLevel: LevelDefinition;
  showWitnessRoute: boolean;
  onToggleWitnessRoute: () => void;
  onGenerateLevel: (cfg: PCGConfig) => void;
}

const SIZES = [7, 9, 11, 13, 15, 17, 19];

const DIFFICULTIES: Array<{ value: DifficultyTier; label: string }> = [
  { value: 'easy', label: '入門 (Easy)' },
  { value: 'normal', label: '標準 (Normal)' },
  { value: 'hard', label: '進階 (Hard)' },
  { value: 'extreme', label: '極限 (Extreme)' },
];

const MISSIONS: Array<{ value: MissionType; label: string; desc: string }> = [
  {
    value: 'reach_goal',
    label: '終點導航（含環狀迴路）',
    desc: '在多分支迴路迷宮抵達終點，破除單純貼牆法',
  },
  {
    value: 'collect_and_exit',
    label: '全區資料結晶蒐集',
    desc: '須遍歷分支集滿所有結晶後終點才會解鎖',
  },
  {
    value: 'key_door_unlock',
    label: '門禁鑰匙拓撲解鎖',
    desc: '先繞道取得對應顏色鑰匙，再開啟咽喉門禁',
  },
  {
    value: 'switch_laser_sync',
    label: '雷射閘門開關同步',
    desc: '先抵達開關解除雷射封鎖，才能通過主幹道',
  },
  {
    value: 'energy_budget_route',
    label: '能量預算最佳化路徑',
    desc: '含高耗能泥沼與嚴格能量上限，迫使尋找最低成本路徑',
  },
  {
    value: 'ordered_beacons',
    label: '依序信標校準 (1→2→3)',
    desc: '嚴格按編號順序校準多座信標後前往終點',
  },
];

export function PCGWorkshopPanel({
  currentLevel,
  showWitnessRoute,
  onToggleWitnessRoute,
  onGenerateLevel,
}: PCGWorkshopPanelProps) {
  const [seed, setSeed] = useState(
    currentLevel.pcgMeta?.seed ?? 'carbon-wfc-2026'
  );
  const [gridSize, setGridSize] = useState(
    currentLevel.category === 'pcg' ? currentLevel.width : 11
  );
  const [difficulty, setDifficulty] = useState<DifficultyTier>(
    currentLevel.pcgMeta?.difficulty ?? 'normal'
  );
  const [missionType, setMissionType] = useState<MissionType>(
    currentLevel.category === 'pcg'
      ? currentLevel.missionType
      : 'key_door_unlock'
  );
  const [includeMud, setIncludeMud] = useState(false);
  const [includePortals, setIncludePortals] = useState(false);
  const [adversarialPlacement, setAdversarialPlacement] = useState(false);
  const [recipeInput, setRecipeInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [recipeError, setRecipeError] = useState<string | null>(null);

  const activeConfig: PCGConfig = {
    seed: seed.trim() || 'blocklab-default',
    width: gridSize,
    height: gridSize,
    difficulty,
    missionType,
    includeMud,
    includePortals,
    adversarialPlacement,
  };

  const handleRandomSeed = () => {
    const nextSeed = `lab-${Math.random().toString(36).slice(2, 8)}`;
    setSeed(nextSeed);
    onGenerateLevel({ ...activeConfig, seed: nextSeed });
  };

  const handleCopyRecipe = async () => {
    const code =
      currentLevel.pcgMeta?.recipeCode ?? formatPCGRecipe(activeConfig);
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setRecipeInput(code);
    }
  };

  const handleImportRecipe = () => {
    const parsed = parsePCGRecipe(recipeInput);
    if (!parsed) {
      setRecipeError('配方碼格式無效，範例：BL1|seed123|11x11|normal|key_door_unlock|std');
      return;
    }
    setRecipeError(null);
    setSeed(parsed.seed);
    setGridSize(parsed.width);
    setDifficulty(parsed.difficulty);
    setMissionType(parsed.missionType);
    setIncludeMud(Boolean(parsed.includeMud));
    setIncludePortals(Boolean(parsed.includePortals));
    setAdversarialPlacement(Boolean(parsed.adversarialPlacement));
    onGenerateLevel(parsed);
  };

  const meta = currentLevel.pcgMeta;

  return (
    <div className="pcg-workshop-card" id="pcg-workshop-panel">
      <div className="pcg-header">
        <div>
          <h3>CG-WFC 自動地圖生成工坊</h3>
          <p>
            以波函數坍縮（WFC）為基礎，結合 2×2 結構反團塊約束、難度熵梯度、快照回溯修復與多狀態空間可行性驗證。
          </p>
        </div>
      </div>

      <div className="pcg-controls-grid">
        <div className="field-group">
          <label htmlFor="pcg-seed-input">重現種子碼 (Seed)</label>
          <div className="seed-input-row">
            <input
              id="pcg-seed-input"
              type="text"
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              placeholder="輸入任意種子字串"
            />
            <button
              id="btn-pcg-random-seed"
              type="button"
              className="secondary-btn"
              onClick={handleRandomSeed}
              title="隨機產生新種子並生成地圖"
            >
              <Dices size={15} />
              <span>隨機</span>
            </button>
          </div>
        </div>

        <div className="field-group">
          <label htmlFor="pcg-size-select">地圖尺寸 (W×H)</label>
          <select
            id="pcg-size-select"
            value={gridSize}
            onChange={(e) => setGridSize(Number(e.target.value))}
          >
            {SIZES.map((s) => (
              <option key={s} value={s}>
                {s} × {s} 格
              </option>
            ))}
          </select>
        </div>

        <div className="field-group">
          <label htmlFor="pcg-difficulty-select">拓撲難度</label>
          <select
            id="pcg-difficulty-select"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as DifficultyTier)}
          >
            {DIFFICULTIES.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        <div className="field-group full-span">
          <label htmlFor="pcg-mission-select">任務目標與策略規則</label>
          <select
            id="pcg-mission-select"
            value={missionType}
            onChange={(e) => setMissionType(e.target.value as MissionType)}
          >
            {MISSIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label} — {m.desc}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="pcg-checkbox-strip">
        <label className="check-pill">
          <input
            id="chk-pcg-mud"
            type="checkbox"
            checked={includeMud}
            onChange={(e) => setIncludeMud(e.target.checked)}
          />
          <span>混入泥沼地形 (-3⚡)</span>
        </label>
        <label className="check-pill">
          <input
            id="chk-pcg-portals"
            type="checkbox"
            checked={includePortals}
            onChange={(e) => setIncludePortals(e.target.checked)}
          />
          <span>加入量子傳送陣 (A↔A)</span>
        </label>
        <label className="check-pill">
          <input
            id="chk-pcg-adv"
            type="checkbox"
            checked={adversarialPlacement}
            onChange={(e) => setAdversarialPlacement(e.target.checked)}
          />
          <span>最深對抗式終點配置</span>
        </label>
      </div>

      <div className="pcg-action-row">
        <button
          id="btn-pcg-generate"
          type="button"
          className="primary-action-btn"
          onClick={() => onGenerateLevel(activeConfig)}
        >
          <Sparkles size={15} />
          <span>生成並驗證 CG-WFC 地圖</span>
        </button>

        {meta && (
          <button
            id="btn-pcg-toggle-witness"
            type="button"
            className={`secondary-btn ${showWitnessRoute ? 'active-toggle' : ''}`}
            onClick={onToggleWitnessRoute}
          >
            <Eye size={15} />
            <span>{showWitnessRoute ? '隱藏驗證路徑' : '預覽驗證路徑'}</span>
          </button>
        )}
      </div>

      {meta && (
        <div className="pcg-verification-certificate">
          <div className="cert-header">
            <span className="cert-ok">
              <CheckCircle2 size={15} />
              任務可完成性已驗證（狀態空間探索 {meta.stateSpaceExplored} 節點）
            </span>
            <button
              id="btn-pcg-copy-recipe"
              type="button"
              className="mini-btn"
              onClick={handleCopyRecipe}
            >
              <Copy size={12} />
              <span>{copied ? '已複製配方' : '複製配方碼'}</span>
            </button>
          </div>
          <div className="cert-metrics-row">
            <span>最佳步數：{meta.optimalSteps} 步</span>
            <span>最低耗能：{meta.optimalEnergy} ⚡</span>
            <span>可通行格 V：{meta.walkableCells}</span>
            <span>環狀迴路：{meta.cycleCount}</span>
            <span>平均分支度：{meta.branchingFactor}</span>
            <span>WFC 回溯修復：{meta.backtrackRepairs} 次</span>
            <span>
              右手貼牆法：
              <strong>
                {meta.wallFollowerSolvable ? '可通關' : '無法通關（需搜尋策略）'}
              </strong>
            </span>
          </div>
          <code className="recipe-code-line">{meta.recipeCode}</code>
        </div>
      )}

      <div className="pcg-reproduce-box">
        <input
          id="pcg-recipe-import-input"
          type="text"
          value={recipeInput}
          onChange={(e) => setRecipeInput(e.target.value)}
          placeholder="貼上 BL1|... 配方碼以 100% 重現相同地圖與機關"
        />
        <button
          id="btn-pcg-import-recipe"
          type="button"
          className="secondary-btn"
          onClick={handleImportRecipe}
        >
          重現配方
        </button>
      </div>
      {recipeError && <div className="inline-error-msg">{recipeError}</div>}
    </div>
  );
}
