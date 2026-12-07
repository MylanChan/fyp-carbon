import type {
  DifficultyTier,
  ExecutionResult,
  LevelDefinition,
  MissionType,
  ResourceLimits,
} from '../types';
import { generatePCGLevel } from '../pcg/wfcGenerator';
import type { ProgramAST } from '../vm/astTypes';
import { runBatchInSandbox } from '../vm/sandboxRunner';

export interface ScaleMapRun {
  mapIndex: number;
  seed: string;
  isAdversarial: boolean;
  gridSize: number;
  walkableCells: number;
  optimalSteps: number;
  passed: boolean;
  outcome: ExecutionResult['outcome'];
  limitHit?: ExecutionResult['limitHit'];
  ops: number;
  peakSpace: number;
  worldSteps: number;
}

export interface ScalePointSummary {
  gridSize: number;
  label: string;
  meanWalkableCells: number; // Input size N (graph vertices V)
  mapCount: number;
  passCount: number;
  passRate: number;
  limitHitCount: number;
  typicalOps: number; // Median P50
  p25Ops: number;
  p75Ops: number;
  worstOps: number; // Observed Max
  typicalSpace: number; // Median P50
  p25Space: number;
  p75Space: number;
  worstSpace: number; // Observed Max
  runs: ScaleMapRun[];
}

export type ComplexityClassLabel =
  | 'O(1) 常數級'
  | 'O(√N) 次線性（走廊直達級）'
  | 'O(N) 線性級（與地圖格數 V 成正比）'
  | 'O(N log N) 準線性級'
  | 'O(N²) 平方級或更高'
  | '無法判定（證據不足）';

export interface GrowthTrendEstimate {
  status: 'determined' | 'inconclusive';
  complexityLabel: ComplexityClassLabel;
  exponentAlpha: number | null;
  rSquared: number | null;
  growthRatioFirstToLast: number | null;
  reason: string;
}

export interface EmpiricalAnalysisConfig {
  baseSeed: string;
  gridSizes: number[];
  mapsPerScale: number;
  difficulty: DifficultyTier;
  missionType: MissionType;
  maxOpsLimit?: number;
}

export interface EmpiricalAnalysisReport {
  config: EmpiricalAnalysisConfig;
  totalRuns: number;
  overallPassRate: number;
  scales: ScalePointSummary[];
  typicalOpsTrend: GrowthTrendEstimate;
  worstOpsTrend: GrowthTrendEstimate;
  typicalSpaceTrend: GrowthTrendEstimate;
  worstSpaceTrend: GrowthTrendEstimate;
  narrativeSummary: string;
}

function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[Math.min(sorted.length - 1, base + 1)];
  return Math.round((sorted[base] + rest * (next - sorted[base])) * 10) / 10;
}

export function estimateGrowthTrend(params: {
  metricName: string;
  mode: 'typical' | 'worst';
  ns: number[];
  ys: number[];
  mapsPerScale: number;
  scalePassRates: number[];
  scaleLimitHits: number[];
  hardCap?: number;
}): GrowthTrendEstimate {
  const {
    metricName,
    mode,
    ns,
    ys,
    mapsPerScale,
    scalePassRates,
    scaleLimitHits,
    hardCap,
  } = params;

  // Guardrail 1: Need at least 4 distinct input scales
  if (ns.length < 4 || ys.length < 4) {
    return {
      status: 'inconclusive',
      complexityLabel: '無法判定（證據不足）',
      exponentAlpha: null,
      rSquared: null,
      growthRatioFirstToLast: null,
      reason: `輸入規模數量不足（目前僅 ${ns.length} 個規模，至少需要 4 個不同規模才能可靠判定 ${metricName} 成長階級）。`,
    };
  }

  // Guardrail 2: Need at least 3 comparable maps per scale
  if (mapsPerScale < 3) {
    return {
      status: 'inconclusive',
      complexityLabel: '無法判定（證據不足）',
      exponentAlpha: null,
      rSquared: null,
      growthRatioFirstToLast: null,
      reason: `每個規模的比較地圖僅 ${mapsPerScale} 張（少於 3 張），樣本數不足以區分典型與最差隨機波動。`,
    };
  }

  // Guardrail 3: Program must actually solve enough maps rather than crashing immediately
  const validScales = scalePassRates.filter((r) => r >= (mode === 'typical' ? 0.5 : 0.34)).length;
  const avgPass =
    scalePassRates.reduce((acc, v) => acc + v, 0) / scalePassRates.length;

  if (avgPass < 0.5 || validScales < 4) {
    return {
      status: 'inconclusive',
      complexityLabel: '無法判定（證據不足）',
      exponentAlpha: null,
      rSquared: null,
      growthRatioFirstToLast: null,
      reason: `程式整體通關率偏低（${Math.round(avgPass * 100)}%），多數地圖提早撞牆或未完成目標，觀測到的${metricName}僅反映失敗中止點，證據不足以判定有效解題複雜度。`,
    };
  }

  // Guardrail 4: Censoring by sandbox resource cap
  if (hardCap !== undefined) {
    const cappedScales = ys.filter((y) => y >= hardCap * 0.98).length;
    const hitScales = scaleLimitHits.filter((c) => c > 0).length;
    if (cappedScales >= 2 || (mode === 'typical' && hitScales >= 3)) {
      return {
        status: 'inconclusive',
        complexityLabel: '無法判定（證據不足）',
        exponentAlpha: null,
        rSquared: null,
        growthRatioFirstToLast: null,
        reason: `有 ${Math.max(cappedScales, hitScales)} 個輸入規模觸及沙盒資源上限（${hardCap}），高規模觀測值被截斷（Right-Censored），無法判定真實漸近成長率。`,
      };
    }
  }

  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const ratio = ys[0] > 0 ? Math.round((ys[ys.length - 1] / ys[0]) * 100) / 100 : null;

  // Check near-constant O(1) usage (e.g. fixed number of scalar variables with no growing collections!)
  if (maxY - minY <= 2 || (minY > 0 && maxY / minY < 1.18)) {
    return {
      status: 'determined',
      complexityLabel: 'O(1) 常數級',
      exponentAlpha: 0,
      rSquared: 1,
      growthRatioFirstToLast: ratio ?? 1,
      reason: `跨所有輸入規模（N = ${Math.round(ns[0])} 至 ${Math.round(
        ns[ns.length - 1]
      )} 格），${metricName}維持在 ${minY}～${maxY} 之間，不隨地圖規模擴大而增長。`,
    };
  }

  // Log-log regression: ln(y) = alpha * ln(N) + beta
  const logNs = ns.map((n) => Math.log(Math.max(1, n)));
  const logYs = ys.map((y) => Math.log(Math.max(1, y)));
  const k = logNs.length;
  const meanX = logNs.reduce((a, b) => a + b, 0) / k;
  const meanY = logYs.reduce((a, b) => a + b, 0) / k;

  let num = 0;
  let den = 0;
  for (let i = 0; i < k; i++) {
    num += (logNs[i] - meanX) * (logYs[i] - meanY);
    den += (logNs[i] - meanX) ** 2;
  }

  const alpha = den > 0 ? num / den : 0;
  const beta = meanY - alpha * meanX;

  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < k; i++) {
    const pred = alpha * logNs[i] + beta;
    ssRes += (logYs[i] - pred) ** 2;
    ssTot += (logYs[i] - meanY) ** 2;
  }

  const rSquared = ssTot > 1e-9 ? Math.max(0, 1 - ssRes / ssTot) : 0;
  const roundedAlpha = Math.round(alpha * 100) / 100;
  const roundedR2 = Math.round(rSquared * 1000) / 1000;

  // Guardrail 5: Poor goodness-of-fit or negative trend
  if (rSquared < 0.72 || alpha < -0.15) {
    return {
      status: 'inconclusive',
      complexityLabel: '無法判定（證據不足）',
      exponentAlpha: roundedAlpha,
      rSquared: roundedR2,
      growthRatioFirstToLast: ratio,
      reason: `對數迴歸擬合度不足（R² = ${roundedR2} < 0.72，估計指數 α ≈ ${roundedAlpha}），不同種子地圖間波動過大，無法穩健歸類至單一成長階級。`,
    };
  }

  // Guardrail 6: Boundary ambiguity zone check if R² is borderline (< 0.80)
  if (
    rSquared < 0.8 &&
    ((alpha > 0.68 && alpha < 0.78) || (alpha > 1.32 && alpha < 1.45))
  ) {
    return {
      status: 'inconclusive',
      complexityLabel: '無法判定（證據不足）',
      exponentAlpha: roundedAlpha,
      rSquared: roundedR2,
      growthRatioFirstToLast: ratio,
      reason: `成長指數 α ≈ ${roundedAlpha} 落在相鄰複雜度階級邊界且擬合度 R² = ${roundedR2} 偏低，建議增加地圖樣本數或擴大輸入規模以進一步區分。`,
    };
  }

  let complexityLabel: ComplexityClassLabel;
  if (alpha < 0.2) {
    complexityLabel = 'O(1) 常數級';
  } else if (alpha < 0.72) {
    complexityLabel = 'O(√N) 次線性（走廊直達級）';
  } else if (alpha < 1.22) {
    complexityLabel = 'O(N) 線性級（與地圖格數 V 成正比）';
  } else if (alpha < 1.55) {
    complexityLabel = 'O(N log N) 準線性級';
  } else {
    complexityLabel = 'O(N²) 平方級或更高';
  }

  return {
    status: 'determined',
    complexityLabel,
    exponentAlpha: roundedAlpha,
    rSquared: roundedR2,
    growthRatioFirstToLast: ratio,
    reason: `冪律擬合 Y ∝ N^${roundedAlpha}（R² = ${roundedR2}），規模由 N=${Math.round(
      ns[0]
    )} 增至 N=${Math.round(ns[ns.length - 1])} 時放大 ${ratio} 倍，符合 ${complexityLabel} 特徵。`,
  };
}

export function buildComparableBenchmarkSuite(
  config: EmpiricalAnalysisConfig
): Array<{
  gridSize: number;
  mapIndex: number;
  isAdversarial: boolean;
  level: LevelDefinition;
}> {
  const suite: Array<{
    gridSize: number;
    mapIndex: number;
    isAdversarial: boolean;
    level: LevelDefinition;
  }> = [];

  for (const size of config.gridSizes) {
    for (let m = 0; m < config.mapsPerScale; m++) {
      const isAdversarial = m === config.mapsPerScale - 1 && config.mapsPerScale >= 2;
      const seed = `${config.baseSeed}-s${size}-m${m + 1}`;
      const level = generatePCGLevel({
        seed,
        width: size,
        height: size,
        difficulty: config.difficulty,
        missionType: config.missionType,
        adversarialPlacement: isAdversarial,
      });
      suite.push({
        gridSize: size,
        mapIndex: m,
        isAdversarial,
        level,
      });
    }
  }
  return suite;
}

export async function runEmpiricalAnalysis(
  program: ProgramAST,
  config: EmpiricalAnalysisConfig,
  onProgress?: (completed: number, total: number) => void
): Promise<EmpiricalAnalysisReport> {
  const maxOpsLimit = config.maxOpsLimit ?? 35000;
  const maxMemLimit = 8192;
  const suite = buildComparableBenchmarkSuite(config);
  const levels = suite.map((s) => s.level);

  const limits: Partial<ResourceLimits> = {
    maxOps: maxOpsLimit,
    maxMemoryUnits: maxMemLimit,
    maxCallDepth: 96,
    maxTimeMs: 1200,
    recordFullTrace: false,
  };

  const results = await runBatchInSandbox(program, levels, limits, onProgress);

  const bySize = new Map<number, ScaleMapRun[]>();
  let totalPassed = 0;

  suite.forEach((item, idx) => {
    const res = results[idx];
    if (res.passed) totalPassed += 1;
    const runEntry: ScaleMapRun = {
      mapIndex: item.mapIndex,
      seed: item.level.pcgMeta?.seed ?? `${item.gridSize}-${item.mapIndex}`,
      isAdversarial: item.isAdversarial,
      gridSize: item.gridSize,
      walkableCells:
        item.level.pcgMeta?.walkableCells ??
        Math.floor(item.gridSize * item.gridSize * 0.45),
      optimalSteps: item.level.pcgMeta?.optimalSteps ?? 0,
      passed: res.passed,
      outcome: res.outcome,
      limitHit: res.limitHit,
      ops: res.totalOps,
      peakSpace: res.peakSpaceUsed,
      worldSteps: res.worldSteps,
    };
    const arr = bySize.get(item.gridSize) ?? [];
    arr.push(runEntry);
    bySize.set(item.gridSize, arr);
  });

  const scales: ScalePointSummary[] = [];
  for (const size of config.gridSizes) {
    const runs = bySize.get(size) ?? [];
    const sortedOps = runs.map((r) => r.ops).sort((a, b) => a - b);
    const sortedSpace = runs.map((r) => r.peakSpace).sort((a, b) => a - b);
    const passCount = runs.filter((r) => r.passed).length;
    const limitHitCount = runs.filter((r) => Boolean(r.limitHit)).length;
    const meanWalkable =
      runs.length > 0
        ? Math.round(
            (runs.reduce((acc, r) => acc + r.walkableCells, 0) / runs.length) *
              10
          ) / 10
        : size * size;

    scales.push({
      gridSize: size,
      label: `${size}×${size}`,
      meanWalkableCells: meanWalkable,
      mapCount: runs.length,
      passCount,
      passRate: runs.length > 0 ? passCount / runs.length : 0,
      limitHitCount,
      typicalOps: quantile(sortedOps, 0.5),
      p25Ops: quantile(sortedOps, 0.25),
      p75Ops: quantile(sortedOps, 0.75),
      worstOps: sortedOps.length > 0 ? sortedOps[sortedOps.length - 1] : 0,
      typicalSpace: quantile(sortedSpace, 0.5),
      p25Space: quantile(sortedSpace, 0.25),
      p75Space: quantile(sortedSpace, 0.75),
      worstSpace:
        sortedSpace.length > 0 ? sortedSpace[sortedSpace.length - 1] : 0,
      runs,
    });
  }

  const ns = scales.map((s) => s.meanWalkableCells);
  const passRates = scales.map((s) => s.passRate);
  const limitHits = scales.map((s) => s.limitHitCount);

  const typicalOpsTrend = estimateGrowthTrend({
    metricName: '典型操作量 (Median Ops)',
    mode: 'typical',
    ns,
    ys: scales.map((s) => s.typicalOps),
    mapsPerScale: config.mapsPerScale,
    scalePassRates: passRates,
    scaleLimitHits: limitHits,
    hardCap: maxOpsLimit,
  });

  const worstOpsTrend = estimateGrowthTrend({
    metricName: '最差操作量 (Max Ops)',
    mode: 'worst',
    ns,
    ys: scales.map((s) => s.worstOps),
    mapsPerScale: config.mapsPerScale,
    scalePassRates: passRates,
    scaleLimitHits: limitHits,
    hardCap: maxOpsLimit,
  });

  const typicalSpaceTrend = estimateGrowthTrend({
    metricName: '典型空間用量 (Median Space)',
    mode: 'typical',
    ns,
    ys: scales.map((s) => s.typicalSpace),
    mapsPerScale: config.mapsPerScale,
    scalePassRates: passRates,
    scaleLimitHits: limitHits,
    hardCap: maxMemLimit,
  });

  const worstSpaceTrend = estimateGrowthTrend({
    metricName: '最差空間用量 (Max Space)',
    mode: 'worst',
    ns,
    ys: scales.map((s) => s.worstSpace),
    mapsPerScale: config.mapsPerScale,
    scalePassRates: passRates,
    scaleLimitHits: limitHits,
    hardCap: maxMemLimit,
  });

  const overallPassRate =
    suite.length > 0 ? Math.round((totalPassed / suite.length) * 1000) / 10 : 0;

  const narrativeSummary =
    typicalOpsTrend.status === 'inconclusive'
      ? `本次實驗共執行 ${suite.length} 張跨規模可比較地圖（通關率 ${overallPassRate}%）。由於「${typicalOpsTrend.reason}」，系統依嚴謹統計準則標示為「無法判定」，避免以不足證據誤導複雜度結論。`
      : `在 ${scales.length} 種輸入規模（共 ${suite.length} 張同規則 CG-WFC 驗證地圖，通關率 ${overallPassRate}%）上，典型操作量呈現 ${typicalOpsTrend.complexityLabel}，最差操作量呈現 ${worstOpsTrend.complexityLabel}；典型空間用量為 ${typicalSpaceTrend.complexityLabel}（最差空間為 ${worstSpaceTrend.complexityLabel}）。`;

  return {
    config,
    totalRuns: suite.length,
    overallPassRate,
    scales,
    typicalOpsTrend,
    worstOpsTrend,
    typicalSpaceTrend,
    worstSpaceTrend,
    narrativeSummary,
  };
}
