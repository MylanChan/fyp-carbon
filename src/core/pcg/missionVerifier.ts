import type { CellConfig, Direction, KeyColor, LevelDefinition } from '../types';
import { dirDelta, turnLeftDir, turnRightDir, WorldSimulator } from '../worldSimulator';

export interface VerificationReport {
  solvable: boolean;
  optimalSteps: number;
  optimalEnergy: number;
  stateSpaceExplored: number;
  wallFollowerSolvable: boolean;
  witnessRoute: Array<{ x: number; y: number }>;
  walkableCells: number;
  cycleCount: number;
  branchingFactor: number;
}

interface IndexedLocations {
  crystalMap: Map<string, number>;
  doorMap: Map<string, { idx: number; color: KeyColor }>;
  portalPairs: Map<string, { x: number; y: number }>;
  initialSwitchMask: number;
}

function indexLevelMechanisms(
  cells: CellConfig[][],
  width: number,
  height: number
): IndexedLocations {
  const crystalMap = new Map<string, number>();
  const doorMap = new Map<string, { idx: number; color: KeyColor }>();
  const portalsByChannel = new Map<string, Array<{ x: number; y: number }>>();
  let cIdx = 0;
  let dIdx = 0;
  let initialSwitchMask = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = cells[y][x];
      const key = `${x},${y}`;
      if (c.crystal && cIdx < 12) {
        crystalMap.set(key, cIdx++);
      }
      if (c.doorColor && !c.doorUnlocked && dIdx < 8) {
        doorMap.set(key, { idx: dIdx++, color: c.doorColor });
      }
      if (c.laserChannel !== undefined && c.laserOpen) {
        initialSwitchMask |= 1 << c.laserChannel;
      }
      if (c.portalChannel) {
        const list = portalsByChannel.get(c.portalChannel) ?? [];
        list.push({ x, y });
        portalsByChannel.set(c.portalChannel, list);
      }
    }
  }

  const portalPairs = new Map<string, { x: number; y: number }>();
  for (const [, pts] of portalsByChannel.entries()) {
    if (pts.length >= 2) {
      portalPairs.set(`${pts[0].x},${pts[0].y}`, pts[1]);
      portalPairs.set(`${pts[1].x},${pts[1].y}`, pts[0]);
    }
  }

  return { crystalMap, doorMap, portalPairs, initialSwitchMask };
}

export function analyzeTopology(
  cells: CellConfig[][],
  width: number,
  height: number
): {
  walkableCells: number;
  cycleCount: number;
  branchingFactor: number;
} {
  let walkable = 0;
  let edgeSum = 0;
  let components = 0;
  const seen = new Set<string>();

  const isOpenStructure = (x: number, y: number) =>
    x >= 0 && x < width && y >= 0 && y < height && cells[y][x].terrain !== 'wall';

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isOpenStructure(x, y)) continue;
      walkable += 1;
      const dirs: Direction[] = ['N', 'E', 'S', 'W'];
      for (const d of dirs) {
        const delta = dirDelta(d);
        if (isOpenStructure(x + delta.dx, y + delta.dy)) {
          edgeSum += 1;
        }
      }
      const k = `${x},${y}`;
      if (!seen.has(k)) {
        components += 1;
        const q: Array<{ x: number; y: number }> = [{ x, y }];
        seen.add(k);
        while (q.length > 0) {
          const cur = q.shift()!;
          for (const d of dirs) {
            const delta = dirDelta(d);
            const nx = cur.x + delta.dx;
            const ny = cur.y + delta.dy;
            const nk = `${nx},${ny}`;
            if (isOpenStructure(nx, ny) && !seen.has(nk)) {
              seen.add(nk);
              q.push({ x: nx, y: ny });
            }
          }
        }
      }
    }
  }

  const undirectedEdges = edgeSum / 2;
  const cycleCount = Math.max(0, undirectedEdges - walkable + components);
  const branchingFactor =
    walkable > 0 ? Math.round((edgeSum / walkable) * 100) / 100 : 0;

  return {
    walkableCells: walkable,
    cycleCount,
    branchingFactor,
  };
}

export function auditRightHandWallFollower(level: LevelDefinition): boolean {
  const sim = new WorldSimulator(level);
  const maxActions = Math.min(level.objectives.maxSteps * 3, 900);

  for (let i = 0; i < maxActions; i++) {
    if (sim.status === 'won') return true;
    if (sim.status === 'failed') return false;

    if (sim.hasCollectibleHere()) {
      sim.pickUp();
      if (sim.checkWinCondition()) return true;
    }

    // Right-hand rule: try right, front, left, back
    const rightDir = turnRightDir(sim.robot.dir);
    const leftDir = turnLeftDir(sim.robot.dir);
    const rightDelta = dirDelta(rightDir);
    const frontDelta = dirDelta(sim.robot.dir);
    const leftDelta = dirDelta(leftDir);

    if (sim.isCellPassableNow(sim.robot.x + rightDelta.dx, sim.robot.y + rightDelta.dy)) {
      sim.turnRight();
      sim.moveForward();
    } else if (
      sim.isCellPassableNow(sim.robot.x + frontDelta.dx, sim.robot.y + frontDelta.dy)
    ) {
      sim.moveForward();
    } else if (
      sim.isCellPassableNow(sim.robot.x + leftDelta.dx, sim.robot.y + leftDelta.dy)
    ) {
      sim.turnLeft();
      sim.moveForward();
    } else {
      sim.turnRight();
      sim.turnRight();
    }
  }
  return sim.status === 'won';
}

interface SearchNode {
  x: number;
  y: number;
  keysMask: number; // bit 0: amber, bit 1: cyan
  doorsMask: number;
  switchMask: number;
  crystalsMask: number;
  podsMask: number;
  beaconCount: number;
  steps: number;
  energySpent: number;
  stateKey: string;
}

export function verifyLevelCompletable(
  level: LevelDefinition,
  maxStates = 65000
): VerificationReport {
  const { width, height, cells, start, goal, objectives } = level;
  const topo = analyzeTopology(cells, width, height);
  const idxInfo = indexLevelMechanisms(cells, width, height);

  const podMap = new Map<string, { idx: number; gain: number }>();
  let pIdx = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (cells[y][x].energyPod && pIdx < 8) {
        podMap.set(`${x},${y}`, { idx: pIdx++, gain: cells[y][x].energyPod! });
      }
    }
  }

  const popcount = (n: number): number => {
    let c = 0;
    let v = n;
    while (v) {
      v &= v - 1;
      c++;
    }
    return c;
  };

  const applyTileAutoInteract = (
    x: number,
    y: number,
    keysMask: number,
    switchMask: number,
    crystalsMask: number,
    podsMask: number,
    beaconCount: number,
    energySpent: number
  ) => {
    const cell = cells[y][x];
    const ck = `${x},${y}`;
    let nk = keysMask;
    const ns = switchMask;
    let nc = crystalsMask;
    let np = podsMask;
    let nb = beaconCount;
    let ne = energySpent;

    if (cell.keyColor === 'amber') nk |= 1;
    if (cell.keyColor === 'cyan') nk |= 2;

    const cBit = idxInfo.crystalMap.get(ck);
    if (cBit !== undefined) {
      nc |= 1 << cBit;
    }

    const pod = podMap.get(ck);
    if (pod !== undefined && (np & (1 << pod.idx)) === 0) {
      np |= 1 << pod.idx;
      ne = Math.max(-12, ne - pod.gain);
    }

    if (cell.beaconOrder !== undefined && cell.beaconOrder === nb + 1) {
      nb += 1;
    }

    return {
      keysMask: nk,
      switchMask: ns,
      crystalsMask: nc,
      podsMask: np,
      beaconCount: nb,
      energySpent: ne,
    };
  };

  const makeKey = (
    x: number,
    y: number,
    k: number,
    d: number,
    s: number,
    c: number,
    p: number,
    b: number
  ) => `${x},${y}|${k}|${d}|${s}|${c}|${p}|${b}`;

  const initApplied = applyTileAutoInteract(
    start.x,
    start.y,
    0,
    idxInfo.initialSwitchMask,
    0,
    0,
    0,
    0
  );

  const startKey = makeKey(
    start.x,
    start.y,
    initApplied.keysMask,
    0,
    initApplied.switchMask,
    initApplied.crystalsMask,
    initApplied.podsMask,
    initApplied.beaconCount
  );

  const startNode: SearchNode = {
    x: start.x,
    y: start.y,
    keysMask: initApplied.keysMask,
    doorsMask: 0,
    switchMask: initApplied.switchMask,
    crystalsMask: initApplied.crystalsMask,
    podsMask: initApplied.podsMask,
    beaconCount: initApplied.beaconCount,
    steps: 0,
    energySpent: initApplied.energySpent,
    stateKey: startKey,
  };

  // Priority queue bucketed by energySpent * 1000 + steps (Dijkstra over state space)
  const bestCost = new Map<string, number>([[startKey, 0]]);
  const parentState = new Map<string, { prevKey: string | null; x: number; y: number }>([
    [startKey, { prevKey: null, x: start.x, y: start.y }],
  ]);

  // Simple binary min-heap for fast Dijkstra
  const heap: Array<{ priority: number; node: SearchNode }> = [
    { priority: 0, node: startNode },
  ];

  const pushHeap = (priority: number, node: SearchNode) => {
    heap.push({ priority, node });
    let idx = heap.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (heap[parent].priority <= heap[idx].priority) break;
      const tmp = heap[parent];
      heap[parent] = heap[idx];
      heap[idx] = tmp;
      idx = parent;
    }
  };

  const popHeap = (): { priority: number; node: SearchNode } | undefined => {
    if (heap.length === 0) return undefined;
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let idx = 0;
      const len = heap.length;
      while (true) {
        const left = idx * 2 + 1;
        const right = left + 1;
        let smallest = idx;
        if (left < len && heap[left].priority < heap[smallest].priority) {
          smallest = left;
        }
        if (right < len && heap[right].priority < heap[smallest].priority) {
          smallest = right;
        }
        if (smallest === idx) break;
        const tmp = heap[idx];
        heap[idx] = heap[smallest];
        heap[smallest] = tmp;
        idx = smallest;
      }
    }
    return top;
  };

  let explored = 0;
  const dirs: Direction[] = ['N', 'E', 'S', 'W'];

  while (heap.length > 0 && explored < maxStates) {
    const popped = popHeap()!;
    const cur = popped.node;
    const recorded = bestCost.get(cur.stateKey);
    const curPriority = (cur.energySpent + 20) * 2048 + cur.steps;
    if (recorded !== undefined && popped.priority > recorded) {
      continue;
    }
    explored += 1;

    const crystalsDone =
      popcount(cur.crystalsMask) >= objectives.requiredCrystals;
    const beaconsDone = cur.beaconCount >= objectives.requiredBeaconCount;
    const atGoal =
      !objectives.reachGoal || (cur.x === goal.x && cur.y === goal.y);

    if (crystalsDone && beaconsDone && atGoal) {
      // Reconstruct witness coordinate route
      const route: Array<{ x: number; y: number }> = [];
      let cursor: string | null = cur.stateKey;
      while (cursor) {
        const info = parentState.get(cursor);
        if (!info) break;
        if (
          route.length === 0 ||
          route[route.length - 1].x !== info.x ||
          route[route.length - 1].y !== info.y
        ) {
          route.push({ x: info.x, y: info.y });
        }
        cursor = info.prevKey;
      }
      route.reverse();

      return {
        solvable: true,
        optimalSteps: cur.steps,
        optimalEnergy: Math.max(0, cur.energySpent),
        stateSpaceExplored: explored,
        wallFollowerSolvable: auditRightHandWallFollower(level),
        witnessRoute: route,
        ...topo,
      };
    }

    if (cur.steps >= objectives.maxSteps) continue;

    // Option A: toggle switch on current cell (0 move steps, flips switch bit)
    const hereCell = cells[cur.y][cur.x];
    if (hereCell.switchId !== undefined) {
      const toggledSwitch = cur.switchMask ^ (1 << hereCell.switchId);
      const sk = makeKey(
        cur.x,
        cur.y,
        cur.keysMask,
        cur.doorsMask,
        toggledSwitch,
        cur.crystalsMask,
        cur.podsMask,
        cur.beaconCount
      );
      const prio = curPriority + 1;
      if ((bestCost.get(sk) ?? Infinity) > prio) {
        bestCost.set(sk, prio);
        parentState.set(sk, { prevKey: cur.stateKey, x: cur.x, y: cur.y });
        pushHeap(prio, {
          ...cur,
          switchMask: toggledSwitch,
          stateKey: sk,
        });
      }
    }

    // Option B: use portal on current cell
    const portalDest = idxInfo.portalPairs.get(`${cur.x},${cur.y}`);
    if (portalDest && cur.energySpent + 1 <= objectives.maxEnergy) {
      const nextSteps = cur.steps + 1;
      const nextEnergy = cur.energySpent + 1;
      const applied = applyTileAutoInteract(
        portalDest.x,
        portalDest.y,
        cur.keysMask,
        cur.switchMask,
        cur.crystalsMask,
        cur.podsMask,
        cur.beaconCount,
        nextEnergy
      );
      const pk = makeKey(
        portalDest.x,
        portalDest.y,
        applied.keysMask,
        cur.doorsMask,
        applied.switchMask,
        applied.crystalsMask,
        applied.podsMask,
        applied.beaconCount
      );
      const prio = (applied.energySpent + 20) * 2048 + nextSteps;
      if ((bestCost.get(pk) ?? Infinity) > prio) {
        bestCost.set(pk, prio);
        parentState.set(pk, {
          prevKey: cur.stateKey,
          x: portalDest.x,
          y: portalDest.y,
        });
        pushHeap(prio, {
          x: portalDest.x,
          y: portalDest.y,
          keysMask: applied.keysMask,
          doorsMask: cur.doorsMask,
          switchMask: applied.switchMask,
          crystalsMask: applied.crystalsMask,
          podsMask: applied.podsMask,
          beaconCount: applied.beaconCount,
          steps: nextSteps,
          energySpent: applied.energySpent,
          stateKey: pk,
        });
      }
    }

    // Option C: orthogonal moves (unlocking adjacent door automatically if holding key)
    for (const d of dirs) {
      const delta = dirDelta(d);
      const nx = cur.x + delta.dx;
      const ny = cur.y + delta.dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const target = cells[ny][nx];
      if (target.terrain === 'wall') continue;

      // Check laser barrier
      if (target.laserChannel !== undefined) {
        const isOpen = (cur.switchMask & (1 << target.laserChannel)) !== 0;
        if (!isOpen) continue;
      }

      // Check locked door
      let nextDoorsMask = cur.doorsMask;
      const doorEntry = idxInfo.doorMap.get(`${nx},${ny}`);
      if (doorEntry) {
        const alreadyUnlocked = (cur.doorsMask & (1 << doorEntry.idx)) !== 0;
        if (!alreadyUnlocked) {
          const neededBit = doorEntry.color === 'amber' ? 1 : 2;
          if ((cur.keysMask & neededBit) === 0) continue;
          nextDoorsMask |= 1 << doorEntry.idx;
        }
      }

      const stepCost = target.terrain === 'mud' ? 3 : 1;
      if (cur.energySpent + stepCost > objectives.maxEnergy) continue;
      const nextSteps = cur.steps + 1;
      if (nextSteps > objectives.maxSteps) continue;

      const applied = applyTileAutoInteract(
        nx,
        ny,
        cur.keysMask,
        cur.switchMask,
        cur.crystalsMask,
        cur.podsMask,
        cur.beaconCount,
        cur.energySpent + stepCost
      );

      const nk = makeKey(
        nx,
        ny,
        applied.keysMask,
        nextDoorsMask,
        applied.switchMask,
        applied.crystalsMask,
        applied.podsMask,
        applied.beaconCount
      );
      const prio = (applied.energySpent + 20) * 2048 + nextSteps;
      if ((bestCost.get(nk) ?? Infinity) > prio) {
        bestCost.set(nk, prio);
        parentState.set(nk, { prevKey: cur.stateKey, x: nx, y: ny });
        pushHeap(prio, {
          x: nx,
          y: ny,
          keysMask: applied.keysMask,
          doorsMask: nextDoorsMask,
          switchMask: applied.switchMask,
          crystalsMask: applied.crystalsMask,
          podsMask: applied.podsMask,
          beaconCount: applied.beaconCount,
          steps: nextSteps,
          energySpent: applied.energySpent,
          stateKey: nk,
        });
      }
    }
  }

  return {
    solvable: false,
    optimalSteps: 0,
    optimalEnergy: 0,
    stateSpaceExplored: explored,
    wallFollowerSolvable: false,
    witnessRoute: [],
    ...topo,
  };
}
