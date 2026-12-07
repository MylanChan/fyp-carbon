import type {
  CellConfig,
  Direction,
  KeyColor,
  LevelDefinition,
  MissionObjectives,
  RelDirection,
  RobotState,
  WorldSnapshot,
} from './types';

const DIR_ORDER: Direction[] = ['N', 'E', 'S', 'W'];

export function turnLeftDir(dir: Direction): Direction {
  const idx = DIR_ORDER.indexOf(dir);
  return DIR_ORDER[(idx + 3) % 4];
}

export function turnRightDir(dir: Direction): Direction {
  const idx = DIR_ORDER.indexOf(dir);
  return DIR_ORDER[(idx + 1) % 4];
}

export function oppositeDir(dir: Direction): Direction {
  const idx = DIR_ORDER.indexOf(dir);
  return DIR_ORDER[(idx + 2) % 4];
}

export function resolveRelDir(facing: Direction, rel: RelDirection): Direction {
  switch (rel) {
    case 'front':
      return facing;
    case 'left':
      return turnLeftDir(facing);
    case 'right':
      return turnRightDir(facing);
    case 'back':
      return oppositeDir(facing);
  }
}

export function dirDelta(dir: Direction): { dx: number; dy: number } {
  switch (dir) {
    case 'N':
      return { dx: 0, dy: -1 };
    case 'E':
      return { dx: 1, dy: 0 };
    case 'S':
      return { dx: 0, dy: 1 };
    case 'W':
      return { dx: -1, dy: 0 };
  }
}

export function coordKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function parseCoordKey(key: string): { x: number; y: number } | null {
  const parts = key.split(',');
  if (parts.length !== 2) return null;
  const x = Number(parts[0].trim());
  const y = Number(parts[1].trim());
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: Math.trunc(x), y: Math.trunc(y) };
}

export function cloneCells(cells: CellConfig[][]): CellConfig[][] {
  return cells.map((row) => row.map((cell) => ({ ...cell })));
}

export interface ActionOutcome {
  ok: boolean;
  label: string;
  log?: string;
}

export class WorldSimulator {
  readonly level: LevelDefinition;
  readonly width: number;
  readonly height: number;
  readonly goal: { x: number; y: number };
  readonly objectives: MissionObjectives;

  cells: CellConfig[][];
  robot: RobotState;
  switchStates: Record<number, boolean>;
  visitedSet: Set<string>;
  inspectedSet: Set<string>;
  frontierCoords: string[];
  markedPathSet: Set<string>;
  status: 'running' | 'won' | 'failed';
  failureReason?: string;

  constructor(level: LevelDefinition) {
    this.level = level;
    this.width = level.width;
    this.height = level.height;
    this.goal = { ...level.goal };
    this.objectives = { ...level.objectives };
    this.cells = cloneCells(level.cells);
    this.robot = {
      x: level.start.x,
      y: level.start.y,
      dir: level.start.dir,
      energy: level.objectives.maxEnergy,
      stepsTaken: 0,
      keys: [],
      crystalsCollected: 0,
      nextBeaconToActivate: 1,
      activatedBeacons: [],
    };
    this.switchStates = {};
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const ch = this.cells[y][x].laserChannel;
        if (ch !== undefined && this.switchStates[ch] === undefined) {
          this.switchStates[ch] = Boolean(this.cells[y][x].laserOpen);
        }
      }
    }
    this.visitedSet = new Set([coordKey(this.robot.x, this.robot.y)]);
    this.inspectedSet = new Set();
    this.frontierCoords = [];
    this.markedPathSet = new Set();
    this.status = 'running';
    this.checkWinCondition();
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.width && y >= 0 && y < this.height;
  }

  getCell(x: number, y: number): CellConfig | null {
    if (!this.inBounds(x, y)) return null;
    return this.cells[y][x];
  }

  isCellPassableNow(x: number, y: number): boolean {
    const cell = this.getCell(x, y);
    if (!cell) return false;
    if (cell.terrain === 'wall') return false;
    if (cell.doorColor && !cell.doorUnlocked) return false;
    if (cell.laserChannel !== undefined && !cell.laserOpen) return false;
    return true;
  }

  getTerrainStepCost(x: number, y: number): number {
    const cell = this.getCell(x, y);
    if (!cell) return 999;
    if (!this.isCellPassableNow(x, y)) return 999;
    return cell.terrain === 'mud' ? 3 : 1;
  }

  areSubObjectivesComplete(): boolean {
    if (this.robot.crystalsCollected < this.objectives.requiredCrystals) {
      return false;
    }
    if (this.robot.activatedBeacons.length < this.objectives.requiredBeaconCount) {
      return false;
    }
    return true;
  }

  checkWinCondition(): boolean {
    if (this.status === 'failed') return false;
    const atGoal =
      !this.objectives.reachGoal ||
      (this.robot.x === this.goal.x && this.robot.y === this.goal.y);
    if (atGoal && this.areSubObjectivesComplete()) {
      this.status = 'won';
      return true;
    }
    return false;
  }

  getIncompleteReason(): string {
    const missing: string[] = [];
    if (this.robot.crystalsCollected < this.objectives.requiredCrystals) {
      missing.push(
        `資料結晶進度不足（已蒐集 ${this.robot.crystalsCollected}/${this.objectives.requiredCrystals}）`
      );
    }
    if (this.robot.activatedBeacons.length < this.objectives.requiredBeaconCount) {
      missing.push(
        `信標校準未完成（已校準 ${this.robot.activatedBeacons.length}/${this.objectives.requiredBeaconCount}）`
      );
    }
    if (
      this.objectives.reachGoal &&
      (this.robot.x !== this.goal.x || this.robot.y !== this.goal.y)
    ) {
      missing.push(
        `角色停留在 (${this.robot.x}, ${this.robot.y})，尚未抵達終點 (${this.goal.x}, ${this.goal.y})`
      );
    }
    return missing.length > 0
      ? `程式執行結束但任務未完成：${missing.join('；')}。`
      : '任務尚未完成。';
  }

  private failWorld(reason: string): ActionOutcome {
    this.status = 'failed';
    this.failureReason = reason;
    return { ok: false, label: reason, log: reason };
  }

  private consumeStepAndEnergy(cost: number, actionDesc: string): boolean {
    this.robot.stepsTaken += 1;
    this.robot.energy -= cost;
    if (this.robot.stepsTaken > this.objectives.maxSteps) {
      this.failWorld(
        `超過關卡行動步數上限（${this.objectives.maxSteps} 步）：${actionDesc}`
      );
      return false;
    }
    if (this.robot.energy < 0) {
      this.robot.energy = 0;
      this.failWorld(
        `能量耗盡！請避開高耗能泥沼、拾取能量艙或改用最短路徑策略（如 BFS）。`
      );
      return false;
    }
    return true;
  }

  moveForward(): ActionOutcome {
    if (this.status !== 'running') {
      return { ok: false, label: '遊戲已結束' };
    }
    const { dx, dy } = dirDelta(this.robot.dir);
    const nx = this.robot.x + dx;
    const ny = this.robot.y + dy;
    return this.stepIntoTarget(nx, ny, `向前移動至 (${nx}, ${ny})`);
  }

  moveCardinal(dir: Direction): ActionOutcome {
    if (this.status !== 'running') {
      return { ok: false, label: '遊戲已結束' };
    }
    this.robot.dir = dir;
    const { dx, dy } = dirDelta(dir);
    const nx = this.robot.x + dx;
    const ny = this.robot.y + dy;
    return this.stepIntoTarget(nx, ny, `朝 ${dir} 移動至 (${nx}, ${ny})`);
  }

  moveToNeighborCoord(nx: number, ny: number): ActionOutcome {
    if (this.status !== 'running') {
      return { ok: false, label: '遊戲已結束' };
    }
    const dx = nx - this.robot.x;
    const dy = ny - this.robot.y;
    if (Math.abs(dx) + Math.abs(dy) !== 1) {
      return this.failWorld(
        `無效的鄰格移動：目標 (${nx}, ${ny}) 與目前位置 (${this.robot.x}, ${this.robot.y}) 不相鄰。`
      );
    }
    if (dx === 1) this.robot.dir = 'E';
    else if (dx === -1) this.robot.dir = 'W';
    else if (dy === 1) this.robot.dir = 'S';
    else if (dy === -1) this.robot.dir = 'N';
    return this.stepIntoTarget(nx, ny, `移動至鄰格 (${nx}, ${ny})`);
  }

  private stepIntoTarget(nx: number, ny: number, desc: string): ActionOutcome {
    if (!this.inBounds(nx, ny)) {
      return this.failWorld(`超出地圖邊界 (${nx}, ${ny})！`);
    }
    const target = this.cells[ny][nx];
    if (target.terrain === 'wall') {
      return this.failWorld(`撞上牆壁 (${nx}, ${ny})！請先用感測積木檢查前方路徑。`);
    }
    if (target.doorColor && !target.doorUnlocked) {
      const colorName = target.doorColor === 'amber' ? '琥珀色' : '青色';
      return this.failWorld(
        `撞上未解鎖的${colorName}門禁 (${nx}, ${ny})！請先取得${colorName}鑰匙並在門前執行「開啟前方門鎖」。`
      );
    }
    if (target.laserChannel !== undefined && !target.laserOpen) {
      return this.failWorld(
        `觸發第 ${target.laserChannel} 頻道雷射屏障 (${nx}, ${ny})！請先切換對應開關關閉雷射。`
      );
    }

    const energyCost = target.terrain === 'mud' ? 3 : 1;
    this.robot.x = nx;
    this.robot.y = ny;
    this.visitedSet.add(coordKey(nx, ny));
    if (!this.consumeStepAndEnergy(energyCost, desc)) {
      return { ok: false, label: this.failureReason ?? '移動失敗' };
    }
    this.checkWinCondition();
    return {
      ok: true,
      label:
        energyCost > 1
          ? `${desc}（泥沼耗能 -${energyCost}）`
          : desc,
    };
  }

  turnLeft(): ActionOutcome {
    if (this.status !== 'running') return { ok: false, label: '遊戲已結束' };
    this.robot.dir = turnLeftDir(this.robot.dir);
    return { ok: true, label: `向左轉（面向 ${this.robot.dir}）` };
  }

  turnRight(): ActionOutcome {
    if (this.status !== 'running') return { ok: false, label: '遊戲已結束' };
    this.robot.dir = turnRightDir(this.robot.dir);
    return { ok: true, label: `向右轉（面向 ${this.robot.dir}）` };
  }

  pickUp(): ActionOutcome {
    if (this.status !== 'running') return { ok: false, label: '遊戲已結束' };
    const cell = this.cells[this.robot.y][this.robot.x];
    const picked: string[] = [];

    if (cell.keyColor) {
      const color: KeyColor = cell.keyColor;
      if (!this.robot.keys.includes(color)) {
        this.robot.keys.push(color);
      }
      cell.keyColor = undefined;
      picked.push(color === 'amber' ? '琥珀鑰匙' : '青色鑰匙');
    }
    if (cell.crystal) {
      cell.crystal = false;
      this.robot.crystalsCollected += 1;
      picked.push(
        `資料結晶 (${this.robot.crystalsCollected}/${this.objectives.requiredCrystals})`
      );
    }
    if (cell.energyPod) {
      const gain = cell.energyPod;
      cell.energyPod = undefined;
      this.robot.energy = Math.min(
        this.objectives.maxEnergy + 12,
        this.robot.energy + gain
      );
      picked.push(`能量艙 (+${gain})`);
    }

    if (picked.length === 0) {
      return {
        ok: true,
        label: `目前格子 (${this.robot.x}, ${this.robot.y}) 沒有可拾取物品`,
      };
    }
    this.checkWinCondition();
    return {
      ok: true,
      label: `拾取：${picked.join('、')}`,
      log: `於 (${this.robot.x}, ${this.robot.y}) 拾取 ${picked.join('、')}`,
    };
  }

  unlockDoorAhead(): ActionOutcome {
    if (this.status !== 'running') return { ok: false, label: '遊戲已結束' };
    const { dx, dy } = dirDelta(this.robot.dir);
    const nx = this.robot.x + dx;
    const ny = this.robot.y + dy;
    const target = this.getCell(nx, ny);
    if (!target || !target.doorColor || target.doorUnlocked) {
      // Also check any orthogonal neighbor if player forgot to face the door directly
      for (const d of DIR_ORDER) {
        const delta = dirDelta(d);
        const adj = this.getCell(this.robot.x + delta.dx, this.robot.y + delta.dy);
        if (adj && adj.doorColor && !adj.doorUnlocked && this.robot.keys.includes(adj.doorColor)) {
          adj.doorUnlocked = true;
          const cName = adj.doorColor === 'amber' ? '琥珀色' : '青色';
          return {
            ok: true,
            label: `使用${cName}鑰匙開啟相鄰門鎖`,
            log: `已解鎖 (${this.robot.x + delta.dx}, ${this.robot.y + delta.dy}) 的${cName}門禁`,
          };
        }
      }
      return { ok: true, label: '前方沒有上鎖的門禁' };
    }
    const needed = target.doorColor;
    const colorName = needed === 'amber' ? '琥珀色' : '青色';
    if (!this.robot.keys.includes(needed)) {
      return this.failWorld(
        `無法開啟 (${nx}, ${ny}) 的${colorName}門鎖：尚未持有${colorName}鑰匙！`
      );
    }
    target.doorUnlocked = true;
    return {
      ok: true,
      label: `開啟 (${nx}, ${ny}) 的${colorName}門鎖`,
      log: `成功解鎖 (${nx}, ${ny}) 的${colorName}門禁`,
    };
  }

  toggleSwitch(): ActionOutcome {
    if (this.status !== 'running') return { ok: false, label: '遊戲已結束' };
    const cell = this.cells[this.robot.y][this.robot.x];
    if (cell.switchId === undefined) {
      return { ok: true, label: '目前位置沒有開關機關' };
    }
    const ch = cell.switchId;
    const nextOpen = !(this.switchStates[ch] ?? false);
    this.switchStates[ch] = nextOpen;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.cells[y][x].laserChannel === ch) {
          this.cells[y][x].laserOpen = nextOpen;
        }
      }
    }
    const stateLabel = nextOpen ? '解除（可通行）' : '啟動（封鎖）';
    return {
      ok: true,
      label: `切換第 ${ch} 號開關 → 雷射屏障${stateLabel}`,
      log: `第 ${ch} 頻道雷射已${stateLabel}`,
    };
  }

  usePortal(): ActionOutcome {
    if (this.status !== 'running') return { ok: false, label: '遊戲已結束' };
    const cell = this.cells[this.robot.y][this.robot.x];
    if (!cell.portalChannel) {
      return { ok: true, label: '目前位置沒有量子傳送陣' };
    }
    const channel = cell.portalChannel;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (
          (x !== this.robot.x || y !== this.robot.y) &&
          this.cells[y][x].portalChannel === channel
        ) {
          this.robot.x = x;
          this.robot.y = y;
          this.visitedSet.add(coordKey(x, y));
          if (!this.consumeStepAndEnergy(1, `傳送至 (${x}, ${y})`)) {
            return { ok: false, label: this.failureReason ?? '傳送失敗' };
          }
          this.checkWinCondition();
          return {
            ok: true,
            label: `啟動 ${channel} 頻道傳送陣 → 躍遷至 (${x}, ${y})`,
            log: `透過傳送陣 ${channel} 抵達 (${x}, ${y})`,
          };
        }
      }
    }
    return { ok: true, label: '找不到配對的傳送陣出口' };
  }

  activateBeacon(): ActionOutcome {
    if (this.status !== 'running') return { ok: false, label: '遊戲已結束' };
    const cell = this.cells[this.robot.y][this.robot.x];
    if (cell.beaconOrder === undefined) {
      return { ok: true, label: '目前位置沒有信標' };
    }
    const order = cell.beaconOrder;
    if (this.robot.activatedBeacons.includes(order)) {
      return { ok: true, label: `第 ${order} 號信標已經校準過了` };
    }
    if (order !== this.robot.nextBeaconToActivate) {
      return this.failWorld(
        `信標校準順序錯誤！應先校準第 ${this.robot.nextBeaconToActivate} 號信標，但目前位於第 ${order} 號信標。`
      );
    }
    this.robot.activatedBeacons.push(order);
    this.robot.nextBeaconToActivate += 1;
    this.checkWinCondition();
    return {
      ok: true,
      label: `成功校準第 ${order} 號信標 (${this.robot.activatedBeacons.length}/${this.objectives.requiredBeaconCount})`,
      log: `已校準第 ${order} 號信標`,
    };
  }

  // Sensors
  canMoveRel(rel: RelDirection): boolean {
    const dir = resolveRelDir(this.robot.dir, rel);
    const { dx, dy } = dirDelta(dir);
    return this.isCellPassableNow(this.robot.x + dx, this.robot.y + dy);
  }

  hasLockedDoorAhead(): boolean {
    const { dx, dy } = dirDelta(this.robot.dir);
    const cell = this.getCell(this.robot.x + dx, this.robot.y + dy);
    return Boolean(cell && cell.doorColor && !cell.doorUnlocked);
  }

  hasActiveLaserAhead(): boolean {
    const { dx, dy } = dirDelta(this.robot.dir);
    const cell = this.getCell(this.robot.x + dx, this.robot.y + dy);
    return Boolean(cell && cell.laserChannel !== undefined && !cell.laserOpen);
  }

  hasCollectibleHere(): boolean {
    const cell = this.cells[this.robot.y][this.robot.x];
    return Boolean(cell.crystal || cell.keyColor || cell.energyPod);
  }

  hasSwitchHere(): boolean {
    return this.cells[this.robot.y][this.robot.x].switchId !== undefined;
  }

  hasPortalHere(): boolean {
    return this.cells[this.robot.y][this.robot.x].portalChannel !== undefined;
  }

  beaconOrderHere(): number {
    return this.cells[this.robot.y][this.robot.x].beaconOrder ?? 0;
  }

  inspectWalkable(x: number, y: number): boolean {
    if (this.inBounds(x, y)) {
      this.inspectedSet.add(coordKey(x, y));
    }
    return this.isCellPassableNow(x, y);
  }

  inspectCost(x: number, y: number): number {
    if (this.inBounds(x, y)) {
      this.inspectedSet.add(coordKey(x, y));
    }
    return this.getTerrainStepCost(x, y);
  }

  inspectFeature(x: number, y: number): string {
    if (!this.inBounds(x, y)) return 'wall';
    this.inspectedSet.add(coordKey(x, y));
    if (x === this.goal.x && y === this.goal.y) return 'goal';
    const c = this.cells[y][x];
    if (c.terrain === 'wall') return 'wall';
    if (c.doorColor && !c.doorUnlocked) return 'door';
    if (c.laserChannel !== undefined && !c.laserOpen) return 'laser';
    if (c.keyColor) return 'key';
    if (c.crystal) return 'crystal';
    if (c.switchId !== undefined) return 'switch';
    if (c.beaconOrder !== undefined) return 'beacon';
    if (c.portalChannel !== undefined) return 'portal';
    if (c.terrain === 'mud') return 'mud';
    return 'floor';
  }

  markPathCell(x: number, y: number): void {
    if (this.inBounds(x, y)) {
      this.markedPathSet.add(coordKey(x, y));
    }
  }

  updateFrontierOverlay(coords: string[]): void {
    this.frontierCoords = coords.slice(0, 200);
  }

  getSnapshot(): WorldSnapshot {
    return {
      width: this.width,
      height: this.height,
      goal: { ...this.goal },
      cells: cloneCells(this.cells),
      robot: {
        ...this.robot,
        keys: [...this.robot.keys],
        activatedBeacons: [...this.robot.activatedBeacons],
      },
      switchStates: { ...this.switchStates },
      visitedCoords: Array.from(this.visitedSet),
      inspectedCoords: Array.from(this.inspectedSet),
      frontierCoords: [...this.frontierCoords],
      markedPathCoords: Array.from(this.markedPathSet),
      status: this.status,
      failureReason: this.failureReason,
    };
  }
}
