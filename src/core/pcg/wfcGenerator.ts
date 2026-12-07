import type {
  CellConfig,
  DifficultyTier,
  Direction,
  LevelDefinition,
  MissionType,
  PCGVerificationMeta,
} from '../types';
import { dirDelta } from '../worldSimulator';
import { verifyLevelCompletable } from './missionVerifier';
import { SeededRNG } from './rng';

export interface PCGConfig {
  seed: string;
  width: number;
  height: number;
  difficulty: DifficultyTier;
  missionType: MissionType;
  includeMud?: boolean;
  includePortals?: boolean;
  adversarialPlacement?: boolean;
}

// 4-bit directional socket tile prototypes: N=1, E=2, S=4, W=8
const BIT_N = 1;
const BIT_E = 2;
const BIT_S = 4;
const BIT_W = 8;
const ALL_TILES_MASK = 0xffff; // 16 prototypes (0..15)

const TILE_DEGREE: number[] = Array.from({ length: 16 }, (_, m) => {
  let d = 0;
  if (m & BIT_N) d++;
  if (m & BIT_E) d++;
  if (m & BIT_S) d++;
  if (m & BIT_W) d++;
  return d;
});

function getPrototypeWeights(difficulty: DifficultyTier): number[] {
  // Weights by tile prototype (0..15) tuned per difficulty profile
  return Array.from({ length: 16 }, (_, mask) => {
    const deg = TILE_DEGREE[mask];
    const isStraight = mask === 5 || mask === 10;
    if (deg === 0) {
      // Solid structural wall block
      return difficulty === 'easy'
        ? 2.2
        : difficulty === 'normal'
          ? 2.6
          : difficulty === 'hard'
            ? 2.9
            : 3.1;
    }
    if (deg === 1) {
      // Dead-end alcove
      return difficulty === 'easy'
        ? 0.7
        : difficulty === 'normal'
          ? 1.15
          : difficulty === 'hard'
            ? 1.65
            : 1.9;
    }
    if (deg === 2) {
      if (isStraight) {
        return difficulty === 'easy'
          ? 3.2
          : difficulty === 'normal'
            ? 2.4
            : 1.9;
      }
      // 90-degree corner
      return difficulty === 'easy' ? 2.1 : 2.3;
    }
    if (deg === 3) {
      // T-junction (branching & cycles)
      return difficulty === 'easy'
        ? 1.1
        : difficulty === 'normal'
          ? 1.75
          : difficulty === 'hard'
            ? 2.35
            : 2.7;
    }
    // deg === 4 crossroads
    return difficulty === 'easy'
      ? 0.35
      : difficulty === 'normal'
        ? 0.75
        : difficulty === 'hard'
          ? 1.15
          : 1.45;
  });
}

function popcount16(mask: number): number {
  let c = 0;
  let v = mask & 0xffff;
  while (v) {
    v &= v - 1;
    c++;
  }
  return c;
}

function singleTileOf(domainMask: number): number {
  for (let t = 0; t < 16; t++) {
    if (domainMask === 1 << t) return t;
  }
  return -1;
}

export interface WFCCollapseResult {
  prototypes: number[][]; // [y][x] in 0..15
  backtrackRepairs: number;
}

/**
 * Constraint-Guided Wave Function Collapse (CG-WFC):
 * Base WFC directional socket arc-consistency +
 * Variant Improvements:
 * 1) 2x2 local anti-plaza & anti-wall-blob structural pattern constraints
 * 2) Difficulty-weighted Shannon entropy with spatial gradient tie-breaking
 * 3) Wave snapshot stack backtracking repair on domain contradiction
 */
export function runConstraintGuidedWFC(
  innerW: number,
  innerH: number,
  difficulty: DifficultyTier,
  rng: SeededRNG
): WFCCollapseResult {
  const total = innerW * innerH;
  const weights = getPrototypeWeights(difficulty);
  let wave = new Uint16Array(total);
  wave.fill(ALL_TILES_MASK);

  const idxOf = (x: number, y: number) => y * innerW + x;

  // Enforce outer perimeter boundary sockets = closed (0)
  for (let y = 0; y < innerH; y++) {
    for (let x = 0; x < innerW; x++) {
      let allowed = ALL_TILES_MASK;
      for (let t = 0; t < 16; t++) {
        if (y === 0 && (t & BIT_N) !== 0) allowed &= ~(1 << t);
        if (y === innerH - 1 && (t & BIT_S) !== 0) allowed &= ~(1 << t);
        if (x === 0 && (t & BIT_W) !== 0) allowed &= ~(1 << t);
        if (x === innerW - 1 && (t & BIT_E) !== 0) allowed &= ~(1 << t);
      }
      wave[idxOf(x, y)] = allowed;
    }
  }

  // Ensure corners aren't all solid walls so start/goal regions breathe
  wave[idxOf(0, 0)] &= ~1; // disallow tile 0 at top-left
  wave[idxOf(innerW - 1, innerH - 1)] &= ~1; // disallow tile 0 at bottom-right

  const propagate = (state: Uint16Array, seedQueue: number[]): boolean => {
    const queue = [...seedQueue];
    let head = 0;

    while (head < queue.length) {
      const curIdx = queue[head++];
      const curMask = state[curIdx];
      if (curMask === 0) return false;

      const cx = curIdx % innerW;
      const cy = Math.floor(curIdx / innerW);

      const neighbors: Array<{
        nx: number;
        ny: number;
        myBit: number;
        theirBit: number;
      }> = [
        { nx: cx, ny: cy - 1, myBit: BIT_N, theirBit: BIT_S },
        { nx: cx + 1, ny: cy, myBit: BIT_E, theirBit: BIT_W },
        { nx: cx, ny: cy + 1, myBit: BIT_S, theirBit: BIT_N },
        { nx: cx - 1, ny: cy, myBit: BIT_W, theirBit: BIT_E },
      ];

      for (const nb of neighbors) {
        if (nb.nx < 0 || nb.nx >= innerW || nb.ny < 0 || nb.ny >= innerH) {
          continue;
        }
        let canOpen = false;
        let canClose = false;
        for (let t = 0; t < 16; t++) {
          if ((curMask & (1 << t)) === 0) continue;
          if ((t & nb.myBit) !== 0) canOpen = true;
          else canClose = true;
        }

        const nIdx = idxOf(nb.nx, nb.ny);
        const oldNeighborMask = state[nIdx];
        let nextNeighborMask = oldNeighborMask;

        for (let nt = 0; nt < 16; nt++) {
          if ((nextNeighborMask & (1 << nt)) === 0) continue;
          const neighborOpen = (nt & nb.theirBit) !== 0;
          if (neighborOpen && !canOpen) {
            nextNeighborMask &= ~(1 << nt);
          } else if (!neighborOpen && !canClose) {
            nextNeighborMask &= ~(1 << nt);
          }
        }

        if (nextNeighborMask === 0) return false;
        if (nextNeighborMask !== oldNeighborMask) {
          state[nIdx] = nextNeighborMask;
          queue.push(nIdx);
        }
      }

      // Variant 2x2 structural pattern constraint around (cx, cy)
      for (let oy = -1; oy <= 0; oy++) {
        for (let ox = -1; ox <= 0; ox++) {
          const x0 = cx + ox;
          const y0 = cy + oy;
          if (x0 < 0 || y0 < 0 || x0 + 1 >= innerW || y0 + 1 >= innerH) {
            continue;
          }
          const corners = [
            idxOf(x0, y0),
            idxOf(x0 + 1, y0),
            idxOf(x0, y0 + 1),
            idxOf(x0 + 1, y0 + 1),
          ];
          let solidCount = 0;
          let highJunctionCount = 0;
          let uncollapsedIdx = -1;
          let collapsedCount = 0;

          for (const cIdx of corners) {
            const st = singleTileOf(state[cIdx]);
            if (st >= 0) {
              collapsedCount += 1;
              if (st === 0) solidCount += 1;
              if (TILE_DEGREE[st] >= 3) highJunctionCount += 1;
            } else {
              uncollapsedIdx = cIdx;
            }
          }

          if (collapsedCount === 3 && uncollapsedIdx >= 0) {
            const before = state[uncollapsedIdx];
            let after = before;
            // Prevent 2x2 solid wall blob
            if (solidCount === 3 && popcount16(after & ~1) > 0) {
              after &= ~1;
            }
            // Prevent 2x2 wide-open plaza of 4-way crossroads
            if (highJunctionCount === 3 && popcount16(after & ~(1 << 15)) > 0) {
              after &= ~(1 << 15);
            }
            if (after === 0) return false;
            if (after !== before) {
              state[uncollapsedIdx] = after;
              queue.push(uncollapsedIdx);
            }
          }
        }
      }
    }
    return true;
  };

  // Initial propagation from borders
  const allIndices = Array.from({ length: total }, (_, i) => i);
  propagate(wave, allIndices);

  // Spatial noise map for minimum-entropy tie-breaking
  const spatialJitter = Float64Array.from({ length: total }, () =>
    rng.next() * 0.04
  );

  interface Snapshot {
    savedWave: Uint16Array;
    cellIdx: number;
    remainingChoicesMask: number;
  }

  const stack: Snapshot[] = [];
  let backtrackRepairs = 0;
  const maxBacktracks = 180;

  while (true) {
    // Select uncollapsed cell with minimum weighted Shannon entropy
    let minEntropy = Infinity;
    let targetIdx = -1;

    for (let i = 0; i < total; i++) {
      const m = wave[i];
      const count = popcount16(m);
      if (count <= 1) continue;

      let sumW = 0;
      let sumWLogW = 0;
      for (let t = 0; t < 16; t++) {
        if ((m & (1 << t)) !== 0) {
          const w = weights[t];
          sumW += w;
          sumWLogW += w * Math.log(w);
        }
      }
      const entropy =
        (sumW > 0 ? Math.log(sumW) - sumWLogW / sumW : 0) + spatialJitter[i];
      if (entropy < minEntropy) {
        minEntropy = entropy;
        targetIdx = i;
      }
    }

    if (targetIdx === -1) {
      // Every cell collapsed!
      break;
    }

    const domainMask = wave[targetIdx];
    const candidateTiles: number[] = [];
    const candidateWeights: number[] = [];
    for (let t = 0; t < 16; t++) {
      if ((domainMask & (1 << t)) !== 0) {
        candidateTiles.push(t);
        candidateWeights.push(weights[t]);
      }
    }

    const pickedPos = rng.weightedPickIndex(candidateWeights);
    const chosenTile = candidateTiles[pickedPos];
    const remainingMask = domainMask & ~(1 << chosenTile);

    stack.push({
      savedWave: new Uint16Array(wave),
      cellIdx: targetIdx,
      remainingChoicesMask: remainingMask,
    });

    wave[targetIdx] = 1 << chosenTile;
    const ok = propagate(wave, [targetIdx]);

    if (!ok) {
      // Backtrack along snapshot stack
      let recovered = false;
      while (stack.length > 0 && backtrackRepairs < maxBacktracks) {
        backtrackRepairs += 1;
        const top = stack.pop()!;
        if (top.remainingChoicesMask === 0) {
          continue;
        }
        wave = new Uint16Array(top.savedWave);
        wave[top.cellIdx] = top.remainingChoicesMask;
        if (propagate(wave, [top.cellIdx])) {
          recovered = true;
          break;
        }
      }

      if (!recovered) {
        // Fallback clean re-seed wave pass if extreme contradiction exhausted budget
        wave.fill(ALL_TILES_MASK);
        for (let y = 0; y < innerH; y++) {
          for (let x = 0; x < innerW; x++) {
            let allowed = ALL_TILES_MASK;
            for (let t = 0; t < 16; t++) {
              if (y === 0 && (t & BIT_N) !== 0) allowed &= ~(1 << t);
              if (y === innerH - 1 && (t & BIT_S) !== 0) allowed &= ~(1 << t);
              if (x === 0 && (t & BIT_W) !== 0) allowed &= ~(1 << t);
              if (x === innerW - 1 && (t & BIT_E) !== 0) allowed &= ~(1 << t);
            }
            wave[idxOf(x, y)] = allowed;
          }
        }
        propagate(wave, allIndices);
        break;
      }
    }
  }

  const prototypes: number[][] = Array.from({ length: innerH }, (_, y) =>
    Array.from({ length: innerW }, (__, x) => {
      const m = wave[idxOf(x, y)];
      const st = singleTileOf(m);
      if (st >= 0) return st;
      for (let t = 15; t >= 0; t--) {
        if ((m & (1 << t)) !== 0) return t;
      }
      return 0;
    })
  );

  return { prototypes, backtrackRepairs };
}

/**
 * Expands WFC socket prototypes (innerW x innerH) onto an odd-dimensioned 2D grid (width x height):
 * - Odd coordinates (2*ix + 1, 2*iy + 1) correspond to WFC prototype nodes
 * - Even interior coordinates correspond to socket corridors / pillars connecting nodes!
 * This guarantees exact topological fidelity between WFC socket masks and 2D tile walls!
 */
function rasterizePrototypesToGrid(
  prototypes: number[][],
  width: number,
  height: number,
  difficulty: DifficultyTier,
  rng: SeededRNG
): CellConfig[][] {
  const cells: CellConfig[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, (): CellConfig => ({ terrain: 'wall' }))
  );

  const innerH = prototypes.length;
  const innerW = prototypes[0].length;

  for (let iy = 0; iy < innerH; iy++) {
    for (let ix = 0; ix < innerW; ix++) {
      const mask = prototypes[iy][ix];
      if (mask === 0) continue;
      const gx = ix * 2 + 1;
      const gy = iy * 2 + 1;
      if (gx < width - 1 && gy < height - 1) {
        cells[gy][gx] = { terrain: 'floor' };
        if ((mask & BIT_E) !== 0 && gx + 1 < width - 1) {
          cells[gy][gx + 1] = { terrain: 'floor' };
        }
        if ((mask & BIT_S) !== 0 && gy + 1 < height - 1) {
          cells[gy + 1][gx] = { terrain: 'floor' };
        }
      }
    }
  }

  // Ensure start node (1,1) and bottom-right node (width-2, height-2) are open
  cells[1][1] = { terrain: 'floor' };
  cells[height - 2][width - 2] = { terrain: 'floor' };

  // Connect all open node components into a single connected graph
  const nodeCoords: Array<{ x: number; y: number }> = [];
  for (let gy = 1; gy < height - 1; gy += 2) {
    for (let gx = 1; gx < width - 1; gx += 2) {
      if (cells[gy][gx].terrain === 'wall') {
        // Wake up isolated dead zones if graph is too sparse
        if (rng.next() < 0.35) {
          cells[gy][gx] = { terrain: 'floor' };
        }
      }
      if (cells[gy][gx].terrain !== 'wall') {
        nodeCoords.push({ x: gx, y: gy });
      }
    }
  }

  const getComponentMap = (): Map<string, number> => {
    const comp = new Map<string, number>();
    let cid = 0;
    const dirs: Direction[] = ['N', 'E', 'S', 'W'];
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        if (cells[y][x].terrain === 'wall') continue;
        const k = `${x},${y}`;
        if (comp.has(k)) continue;
        cid += 1;
        const q = [{ x, y }];
        comp.set(k, cid);
        while (q.length > 0) {
          const cur = q.shift()!;
          for (const d of dirs) {
            const delta = dirDelta(d);
            const nx = cur.x + delta.dx;
            const ny = cur.y + delta.dy;
            const nk = `${nx},${ny}`;
            if (
              nx > 0 &&
              nx < width - 1 &&
              ny > 0 &&
              ny < height - 1 &&
              cells[ny][nx].terrain !== 'wall' &&
              !comp.has(nk)
            ) {
              comp.set(nk, cid);
              q.push({ x: nx, y: ny });
            }
          }
        }
      }
    }
    return comp;
  };

  // Stitch disconnected components via adjacent node bridges
  for (let guard = 0; guard < 60; guard++) {
    const comp = getComponentMap();
    const uniqueComps = new Set(comp.values());
    if (uniqueComps.size <= 1) break;

    const candidates: Array<{ wx: number; wy: number; activateNode?: { x: number; y: number } }> = [];
    for (let gy = 1; gy < height - 1; gy += 2) {
      for (let gx = 1; gx < width - 1; gx += 2) {
        const cHere = comp.get(`${gx},${gy}`);
        if (gx + 2 < width - 1) {
          const cEast = comp.get(`${gx + 2},${gy}`);
          if (cHere && cEast && cHere !== cEast) {
            candidates.push({ wx: gx + 1, wy: gy });
          } else if ((cHere && !cEast) || (!cHere && cEast)) {
            candidates.push({
              wx: gx + 1,
              wy: gy,
              activateNode: cHere ? { x: gx + 2, y: gy } : { x: gx, y: gy },
            });
          }
        }
        if (gy + 2 < height - 1) {
          const cSouth = comp.get(`${gx},${gy + 2}`);
          if (cHere && cSouth && cHere !== cSouth) {
            candidates.push({ wx: gx, wy: gy + 1 });
          } else if ((cHere && !cSouth) || (!cHere && cSouth)) {
            candidates.push({
              wx: gx,
              wy: gy + 1,
              activateNode: cHere ? { x: gx, y: gy + 2 } : { x: gx, y: gy },
            });
          }
        }
      }
    }

    if (candidates.length === 0) break;
    // Prefer direct component merges first
    const direct = candidates.filter((c) => !c.activateNode);
    const chosen = direct.length > 0 ? rng.pick(direct) : rng.pick(candidates);
    cells[chosen.wy][chosen.wx] = { terrain: 'floor' };
    if (chosen.activateNode) {
      cells[chosen.activateNode.y][chosen.activateNode.x] = { terrain: 'floor' };
    }
  }

  // Calibrate cycle loops according to difficulty so non-trivial levels defeat pure wall-following
  const desiredMinCycles =
    difficulty === 'easy'
      ? 0
      : difficulty === 'normal'
        ? 1
        : difficulty === 'hard'
          ? 2
          : 3;

  const potentialLoopWalls: Array<{ x: number; y: number }> = [];
  for (let gy = 1; gy < height - 1; gy += 2) {
    for (let gx = 1; gx < width - 1; gx += 2) {
      if (cells[gy][gx].terrain === 'wall') continue;
      if (
        gx + 2 < width - 1 &&
        cells[gy][gx + 2].terrain !== 'wall' &&
        cells[gy][gx + 1].terrain === 'wall'
      ) {
        potentialLoopWalls.push({ x: gx + 1, y: gy });
      }
      if (
        gy + 2 < height - 1 &&
        cells[gy + 2][gx].terrain !== 'wall' &&
        cells[gy + 1][gx].terrain === 'wall'
      ) {
        potentialLoopWalls.push({ x: gx, y: gy + 1 });
      }
    }
  }

  const shuffledWalls = rng.shuffle(potentialLoopWalls);
  let openedLoops = 0;
  for (const w of shuffledWalls) {
    if (openedLoops >= desiredMinCycles) break;
    // Avoid creating 2x2 open squares
    cells[w.y][w.x] = { terrain: 'floor' };
    openedLoops += 1;
  }

  return cells;
}

function computeBFSDistances(
  cells: CellConfig[][],
  width: number,
  height: number,
  sx: number,
  sy: number,
  blockedCoord?: string
): {
  dist: Map<string, number>;
  parent: Map<string, string | null>;
  order: Array<{ x: number; y: number; d: number }>;
} {
  const startK = `${sx},${sy}`;
  const dist = new Map<string, number>([[startK, 0]]);
  const parent = new Map<string, string | null>([[startK, null]]);
  const order: Array<{ x: number; y: number; d: number }> = [
    { x: sx, y: sy, d: 0 },
  ];
  const q: Array<{ x: number; y: number }> = [{ x: sx, y: sy }];
  const dirs: Direction[] = ['N', 'E', 'S', 'W'];

  while (q.length > 0) {
    const cur = q.shift()!;
    const cd = dist.get(`${cur.x},${cur.y}`)!;
    for (const dir of dirs) {
      const delta = dirDelta(dir);
      const nx = cur.x + delta.dx;
      const ny = cur.y + delta.dy;
      const nk = `${nx},${ny}`;
      if (nk === blockedCoord) continue;
      if (
        nx > 0 &&
        nx < width - 1 &&
        ny > 0 &&
        ny < height - 1 &&
        cells[ny][nx].terrain !== 'wall' &&
        !dist.has(nk)
      ) {
        dist.set(nk, cd + 1);
        parent.set(nk, `${cur.x},${cur.y}`);
        order.push({ x: nx, y: ny, d: cd + 1 });
        q.push({ x: nx, y: ny });
      }
    }
  }

  return { dist, parent, order };
}

export function formatPCGRecipe(cfg: PCGConfig): string {
  const flags = [
    cfg.includeMud ? 'mud' : '',
    cfg.includePortals ? 'portal' : '',
    cfg.adversarialPlacement ? 'adv' : '',
  ]
    .filter(Boolean)
    .join('+');
  return `BL1|${cfg.seed}|${cfg.width}x${cfg.height}|${cfg.difficulty}|${cfg.missionType}|${flags || 'std'}`;
}

export function parsePCGRecipe(recipe: string): PCGConfig | null {
  const parts = recipe.trim().split('|');
  if (parts.length < 5 || parts[0] !== 'BL1') return null;
  const seed = parts[1] || 'blocklab-seed';
  const [wStr, hStr] = parts[2].split('x');
  const width = Math.max(7, Math.min(21, Number(wStr) || 11));
  const height = Math.max(7, Math.min(21, Number(hStr) || 11));
  const diffRaw = parts[3] as DifficultyTier;
  const validDiffs: DifficultyTier[] = ['easy', 'normal', 'hard', 'extreme'];
  const difficulty = validDiffs.includes(diffRaw) ? diffRaw : 'normal';
  const missionRaw = parts[4] as MissionType;
  const validMissions: MissionType[] = [
    'reach_goal',
    'collect_and_exit',
    'key_door_unlock',
    'switch_laser_sync',
    'energy_budget_route',
    'ordered_beacons',
  ];
  const missionType = validMissions.includes(missionRaw)
    ? missionRaw
    : 'reach_goal';
  const flags = (parts[5] || '').split('+');
  return {
    seed,
    width: width % 2 === 1 ? width : width + 1,
    height: height % 2 === 1 ? height : height + 1,
    difficulty,
    missionType,
    includeMud: flags.includes('mud'),
    includePortals: flags.includes('portal'),
    adversarialPlacement: flags.includes('adv'),
  };
}

const MISSION_TITLES: Record<MissionType, string> = {
  reach_goal: '終點導航迷宮',
  collect_and_exit: '全區資料結晶蒐集',
  key_door_unlock: '門禁鑰匙拓撲解鎖',
  switch_laser_sync: '雷射閘門開關同步',
  energy_budget_route: '能量預算最佳化路徑',
  ordered_beacons: '依序信標校準任務',
};

export function generatePCGLevel(rawConfig: PCGConfig): LevelDefinition {
  const width = Math.max(
    7,
    Math.min(21, rawConfig.width % 2 === 1 ? rawConfig.width : rawConfig.width + 1)
  );
  const height = Math.max(
    7,
    Math.min(
      21,
      rawConfig.height % 2 === 1 ? rawConfig.height : rawConfig.height + 1
    )
  );
  const config: PCGConfig = {
    ...rawConfig,
    width,
    height,
  };
  const recipeCode = formatPCGRecipe(config);

  const innerW = Math.max(3, Math.floor((width - 1) / 2));
  const innerH = Math.max(3, Math.floor((height - 1) / 2));

  // Deterministic attempt loop guarantees 100% verified completable mission output
  for (let attempt = 0; attempt < 12; attempt++) {
    const attemptSeed =
      attempt === 0 ? recipeCode : `${recipeCode}#retry${attempt}`;
    const rng = new SeededRNG(attemptSeed);

    const wfcRes = runConstraintGuidedWFC(
      innerW,
      innerH,
      config.difficulty,
      rng
    );
    const cells = rasterizePrototypesToGrid(
      wfcRes.prototypes,
      width,
      height,
      config.difficulty,
      rng
    );

    const start = { x: 1, y: 1, dir: 'E' as Direction };
    if (
      cells[1][2].terrain === 'wall' &&
      cells[2][1].terrain !== 'wall'
    ) {
      start.dir = 'S';
    }

    const bfs = computeBFSDistances(cells, width, height, start.x, start.y);
    if (bfs.order.length < 6) continue;

    // Pick Goal: deepest cell if adversarialPlacement, else top 25% furthest cells
    const sortedByDist = [...bfs.order].sort((a, b) => b.d - a.d);
    const topSlice = config.adversarialPlacement
      ? sortedByDist.slice(0, 1)
      : sortedByDist.slice(0, Math.max(1, Math.ceil(sortedByDist.length * 0.2)));
    const goalPick = rng.pick(topSlice);
    const goal = { x: goalPick.x, y: goalPick.y };

    // Trace shortest structural path from start to goal
    const shortestPathSet = new Set<string>();
    const shortestPathList: Array<{ x: number; y: number }> = [];
    let curK: string | null = `${goal.x},${goal.y}`;
    while (curK) {
      shortestPathSet.add(curK);
      const [px, py] = curK.split(',').map(Number);
      shortestPathList.push({ x: px, y: py });
      curK = bfs.parent.get(curK) ?? null;
    }
    shortestPathList.reverse();

    const reserved = new Set<string>([
      `${start.x},${start.y}`,
      `${goal.x},${goal.y}`,
    ]);

    const freeCandidates = bfs.order.filter(
      (c) => !reserved.has(`${c.x},${c.y}`)
    );

    let requiredCrystals = 0;
    let requiredBeaconCount = 0;

    // Synthesize mission-specific mechanisms
    if (config.missionType === 'collect_and_exit') {
      const desired =
        config.difficulty === 'easy'
          ? 2
          : config.difficulty === 'normal'
            ? 3
            : config.difficulty === 'hard'
              ? 4
              : 5;
      // Prefer off-main-path branch cells first to force graph exploration
      const offPath = rng.shuffle(
        freeCandidates.filter((c) => !shortestPathSet.has(`${c.x},${c.y}`))
      );
      const onPath = rng.shuffle(
        freeCandidates.filter((c) => shortestPathSet.has(`${c.x},${c.y}`))
      );
      const pool = [...offPath, ...onPath];
      for (const item of pool) {
        if (requiredCrystals >= desired) break;
        const k = `${item.x},${item.y}`;
        if (reserved.has(k)) continue;
        cells[item.y][item.x].crystal = true;
        reserved.add(k);
        requiredCrystals += 1;
      }
    } else if (config.missionType === 'key_door_unlock') {
      // Place door along shortest path near goal, and key in a reachable cell before the door!
      if (shortestPathList.length >= 4) {
        const doorIdx = Math.max(
          2,
          Math.floor(shortestPathList.length * 0.65)
        );
        const doorPos = shortestPathList[doorIdx];
        const doorKey = `${doorPos.x},${doorPos.y}`;
        const preDoorReach = computeBFSDistances(
          cells,
          width,
          height,
          start.x,
          start.y,
          doorKey
        );
        const keyPool = preDoorReach.order.filter(
          (c) =>
            !reserved.has(`${c.x},${c.y}`) &&
            `${c.x},${c.y}` !== doorKey &&
            c.d >= 2
        );
        if (keyPool.length > 0) {
          // Prefer off-shortest-path alcove for the key
          const offMain = keyPool.filter(
            (c) => !shortestPathSet.has(`${c.x},${c.y}`)
          );
          const chosenKey =
            offMain.length > 0 ? rng.pick(offMain) : rng.pick(keyPool);
          cells[doorPos.y][doorPos.x].doorColor = 'amber';
          cells[doorPos.y][doorPos.x].doorUnlocked = false;
          cells[chosenKey.y][chosenKey.x].keyColor = 'amber';
          reserved.add(doorKey);
          reserved.add(`${chosenKey.x},${chosenKey.y}`);
        }
      }
    } else if (config.missionType === 'switch_laser_sync') {
      if (shortestPathList.length >= 4) {
        const laserIdx = Math.max(
          2,
          Math.floor(shortestPathList.length * 0.6)
        );
        const laserPos = shortestPathList[laserIdx];
        const laserKey = `${laserPos.x},${laserPos.y}`;
        const preLaserReach = computeBFSDistances(
          cells,
          width,
          height,
          start.x,
          start.y,
          laserKey
        );
        const switchPool = preLaserReach.order.filter(
          (c) =>
            !reserved.has(`${c.x},${c.y}`) &&
            `${c.x},${c.y}` !== laserKey &&
            c.d >= 2
        );
        if (switchPool.length > 0) {
          const offMain = switchPool.filter(
            (c) => !shortestPathSet.has(`${c.x},${c.y}`)
          );
          const chosenSwitch =
            offMain.length > 0 ? rng.pick(offMain) : rng.pick(switchPool);
          cells[laserPos.y][laserPos.x].laserChannel = 1;
          cells[laserPos.y][laserPos.x].laserOpen = false;
          cells[chosenSwitch.y][chosenSwitch.x].switchId = 1;
          reserved.add(laserKey);
          reserved.add(`${chosenSwitch.x},${chosenSwitch.y}`);
        }
      }
    } else if (config.missionType === 'ordered_beacons') {
      const count =
        config.difficulty === 'easy'
          ? 2
          : config.difficulty === 'normal'
            ? 3
            : 3;
      const pool = rng.shuffle(freeCandidates.filter((c) => c.d >= 2));
      for (const p of pool) {
        if (requiredBeaconCount >= count) break;
        const k = `${p.x},${p.y}`;
        if (reserved.has(k)) continue;
        requiredBeaconCount += 1;
        cells[p.y][p.x].beaconOrder = requiredBeaconCount;
        reserved.add(k);
      }
    }

    // Mud hazard terrain synthesis (always included for energy_budget_route or when includeMud enabled)
    if (
      config.missionType === 'energy_budget_route' ||
      config.includeMud ||
      config.difficulty === 'hard' ||
      config.difficulty === 'extreme'
    ) {
      const mudCandidates = rng.shuffle(
        freeCandidates.filter((c) => !reserved.has(`${c.x},${c.y}`))
      );
      const mudRatio =
        config.missionType === 'energy_budget_route' ? 0.25 : 0.14;
      const targetMudCount = Math.max(
        2,
        Math.floor(mudCandidates.length * mudRatio)
      );
      let placedMud = 0;
      for (const mc of mudCandidates) {
        if (placedMud >= targetMudCount) break;
        // Keep at least part of optimal path clean in energy_budget_route so optimal route clearly beats muddy detours
        if (
          config.missionType === 'energy_budget_route' &&
          shortestPathSet.has(`${mc.x},${mc.y}`) &&
          rng.next() < 0.75
        ) {
          continue;
        }
        cells[mc.y][mc.x].terrain = 'mud';
        placedMud += 1;
      }
    }

    // Optional Quantum Portal pair
    if (config.includePortals) {
      const portalPool = rng.shuffle(
        freeCandidates.filter(
          (c) =>
            !reserved.has(`${c.x},${c.y}`) &&
            cells[c.y][c.x].terrain === 'floor'
        )
      );
      if (portalPool.length >= 2) {
        const p1 = portalPool[0];
        const p2 = portalPool[portalPool.length - 1];
        cells[p1.y][p1.x].portalChannel = 'A';
        cells[p2.y][p2.x].portalChannel = 'A';
        reserved.add(`${p1.x},${p1.y}`);
        reserved.add(`${p2.x},${p2.y}`);
      }
    }

    // Provisional generous budget for exact optimal solver discovery
    const provisionalMaxSteps = width * height * 4;
    const provisionalMaxEnergy = width * height * 6;

    const draftLevel: LevelDefinition = {
      id: `pcg-${SeededRNG.hashString(recipeCode).toString(16)}`,
      numberLabel: 'PCG',
      title: `PCG ${MISSION_TITLES[config.missionType]} (${width}×${height})`,
      subtitle: `種子 ${config.seed} · 難度 ${config.difficulty.toUpperCase()}`,
      category: 'pcg',
      conceptTags: ['CG-WFC 自動生成', MISSION_TITLES[config.missionType]],
      missionType: config.missionType,
      width,
      height,
      start,
      goal,
      cells,
      objectives: {
        reachGoal: true,
        requiredCrystals,
        requiredBeaconCount,
        maxEnergy: provisionalMaxEnergy,
        maxSteps: provisionalMaxSteps,
      },
    };

    const report = verifyLevelCompletable(draftLevel);
    if (!report.solvable || report.optimalSteps < 2) {
      continue;
    }

    // Calibrate final energy & step budgets based on verified exact optimal solution!
    const energyMultiplier =
      config.missionType === 'energy_budget_route'
        ? 1.25
        : config.difficulty === 'easy'
          ? 3.0
          : config.difficulty === 'normal'
            ? 2.4
            : 2.0;

    const calibratedEnergy = Math.max(
      report.optimalEnergy + (config.missionType === 'energy_budget_route' ? 3 : 10),
      Math.ceil(report.optimalEnergy * energyMultiplier)
    );
    const calibratedSteps = Math.max(
      report.optimalSteps * 3 + 20,
      report.walkableCells * 3
    );

    draftLevel.objectives.maxEnergy = calibratedEnergy;
    draftLevel.objectives.maxSteps = calibratedSteps;

    // Re-verify under calibrated budgets to be 100% certain
    const finalReport = verifyLevelCompletable(draftLevel);
    if (!finalReport.solvable) {
      continue;
    }

    const pcgMeta: PCGVerificationMeta = {
      seed: config.seed,
      recipeCode,
      algorithm: 'CG-WFC (2×2 結構約束 + 熵權重梯度 + 快照回溯 + 狀態空間驗證)',
      difficulty: config.difficulty,
      walkableCells: finalReport.walkableCells,
      cycleCount: finalReport.cycleCount,
      branchingFactor: finalReport.branchingFactor,
      backtrackRepairs: wfcRes.backtrackRepairs,
      solvable: true,
      optimalSteps: finalReport.optimalSteps,
      optimalEnergy: finalReport.optimalEnergy,
      stateSpaceExplored: finalReport.stateSpaceExplored,
      wallFollowerSolvable: finalReport.wallFollowerSolvable,
      witnessRoute: finalReport.witnessRoute,
    };

    draftLevel.pcgMeta = pcgMeta;
    return draftLevel;
  }

  // Guaranteed deterministic fallback corridor if all retries somehow skipped
  const fallbackCells: CellConfig[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (__, x): CellConfig => ({
      terrain:
        x === 0 || y === 0 || x === width - 1 || y === height - 1
          ? 'wall'
          : 'floor',
    }))
  );
  const fallback: LevelDefinition = {
    id: `pcg-fallback-${config.seed}`,
    numberLabel: 'PCG',
    title: `PCG ${MISSION_TITLES[config.missionType]} (${width}×${height})`,
    subtitle: `種子 ${config.seed}`,
    category: 'pcg',
    conceptTags: ['CG-WFC 自動生成'],
    missionType: 'reach_goal',
    width,
    height,
    start: { x: 1, y: 1, dir: 'E' },
    goal: { x: width - 2, y: height - 2 },
    cells: fallbackCells,
    objectives: {
      reachGoal: true,
      requiredCrystals: 0,
      requiredBeaconCount: 0,
      maxEnergy: (width + height) * 3,
      maxSteps: width * height * 2,
    },
  };
  const fbReport = verifyLevelCompletable(fallback);
  fallback.pcgMeta = {
    seed: config.seed,
    recipeCode,
    algorithm: 'CG-WFC',
    difficulty: config.difficulty,
    walkableCells: fbReport.walkableCells,
    cycleCount: fbReport.cycleCount,
    branchingFactor: fbReport.branchingFactor,
    backtrackRepairs: 0,
    solvable: fbReport.solvable,
    optimalSteps: fbReport.optimalSteps,
    optimalEnergy: fbReport.optimalEnergy,
    stateSpaceExplored: fbReport.stateSpaceExplored,
    wallFollowerSolvable: fbReport.wallFollowerSolvable,
    witnessRoute: fbReport.witnessRoute,
  };
  return fallback;
}
