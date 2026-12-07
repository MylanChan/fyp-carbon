import type {
  CollectionSnapshot,
  Direction,
  ExecutionResult,
  ResourceLimits,
  RuntimeCollection,
  RuntimeValue,
  ScopeSnapshot,
  TraceFrame,
} from '../types';
import {
  coordKey,
  dirDelta,
  parseCoordKey,
  WorldSimulator,
} from '../worldSimulator';
import type { LevelDefinition } from '../types';
import type { ExprNode, ProgramAST, StmtNode } from './astTypes';

export const DEFAULT_RESOURCE_LIMITS: ResourceLimits = {
  maxOps: 20000,
  maxWorldSteps: 600,
  maxCallDepth: 64,
  maxMemoryUnits: 4096,
  maxTimeMs: 1500,
  recordFullTrace: true,
  maxTraceFrames: 2400,
};

class VMAbortError extends Error {
  readonly kind: 'limit' | 'runtime' | 'world_end';
  readonly limitHit?: ExecutionResult['limitHit'];
  readonly blockId: string | null;

  constructor(
    message: string,
    kind: 'limit' | 'runtime' | 'world_end',
    blockId: string | null,
    limitHit?: ExecutionResult['limitHit']
  ) {
    super(message);
    this.kind = kind;
    this.blockId = blockId;
    this.limitHit = limitHit;
  }
}

class ReturnSignal {
  readonly value: RuntimeValue;
  constructor(value: RuntimeValue) {
    this.value = value;
  }
}

class BreakSignal {}
class ContinueSignal {}

interface CallFrame {
  name: string;
  vars: Map<string, RuntimeValue>;
}

function isCollection(v: RuntimeValue): v is RuntimeCollection {
  return typeof v === 'object' && v !== null && 'kind' in v;
}

function isPrimitive(
  v: RuntimeValue
): v is number | string | boolean | null {
  return !isCollection(v);
}

function formatPrimitive(v: number | string | boolean | null): string {
  if (v === null) return 'null';
  if (typeof v === 'string') return `"${v}"`;
  return String(v);
}

function formatValueShort(v: RuntimeValue): string {
  if (!isCollection(v)) return formatPrimitive(v);
  if (v.kind === 'map') {
    const keys = Object.keys(v.entries ?? {});
    return `字典(${keys.length})`;
  }
  const len = v.items?.length ?? 0;
  const labelMap: Record<RuntimeCollection['kind'], string> = {
    list: '清單',
    queue: '佇列',
    stack: '堆疊',
    set: '集合',
    map: '字典',
  };
  return `${labelMap[v.kind]}(${len})`;
}

function toTruthy(v: RuntimeValue): boolean {
  if (v === null || v === false || v === 0 || v === '') return false;
  if (isCollection(v)) {
    if (v.kind === 'map') return Object.keys(v.entries ?? {}).length > 0;
    return (v.items?.length ?? 0) > 0;
  }
  return true;
}

function toNumber(v: RuntimeValue, blockId: string | null): number {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) {
      throw new VMAbortError('數值運算產生無限大或 NaN（例如除以 0）', 'runtime', blockId);
    }
    return v;
  }
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  throw new VMAbortError(
    `型別錯誤：預期為數字，但收到 ${formatValueShort(v)}`,
    'runtime',
    blockId
  );
}

export function executeProgram(
  program: ProgramAST,
  level: LevelDefinition,
  partialLimits?: Partial<ResourceLimits>
): ExecutionResult {
  const limits: ResourceLimits = {
    ...DEFAULT_RESOURCE_LIMITS,
    maxWorldSteps: Math.max(
      level.objectives.maxSteps,
      partialLimits?.maxWorldSteps ?? level.objectives.maxSteps
    ),
    ...partialLimits,
  };

  const startTime = performance.now();
  const world = new WorldSimulator(level);

  const globalFrame: CallFrame = {
    name: '主程式 (main)',
    vars: new Map<string, RuntimeValue>(),
  };
  const callStack: CallFrame[] = [globalFrame];

  let opCount = 0;
  let spaceUsed = 1;
  let peakSpaceUsed = 1;
  let maxCallDepthReached = 1;
  let lastBlockId: string | null = null;
  const frames: TraceFrame[] = [];

  const computeSpace = (): number => {
    let units = callStack.length;
    for (const frame of callStack) {
      for (const [, val] of frame.vars) {
        units += 1;
        if (isCollection(val)) {
          if (val.kind === 'map') {
            units += Object.keys(val.entries ?? {}).length;
          } else {
            units += val.items?.length ?? 0;
          }
        }
      }
    }
    return units;
  };

  const syncMemoryAndLimits = (blockId: string | null) => {
    spaceUsed = computeSpace();
    if (spaceUsed > peakSpaceUsed) {
      peakSpaceUsed = spaceUsed;
    }
    if (spaceUsed > limits.maxMemoryUnits) {
      throw new VMAbortError(
        `記憶體與資料結構用量超過上限（${spaceUsed} > ${limits.maxMemoryUnits} 單位）。請檢查是否在迴圈中無限制新增元素至清單、佇列或堆疊。`,
        'limit',
        blockId,
        'memory'
      );
    }
  };

  const tickOp = (blockId: string | null, cost = 1) => {
    if (blockId) lastBlockId = blockId;
    opCount += cost;
    if (opCount > limits.maxOps) {
      throw new VMAbortError(
        `超過操作次數安全上限（${limits.maxOps} 次操作）。程式可能陷入無窮迴圈或演算法效率過低。`,
        'limit',
        blockId,
        'ops'
      );
    }
    if ((opCount & 31) === 0) {
      const elapsed = performance.now() - startTime;
      if (elapsed > limits.maxTimeMs) {
        throw new VMAbortError(
          `執行時間超過安全沙盒時限（${limits.maxTimeMs} ms），已強制中止。`,
          'limit',
          blockId,
          'timeout'
        );
      }
    }
  };

  const extractFrontierCoords = (): string[] => {
    const coords: string[] = [];
    for (const frame of callStack) {
      for (const [, val] of frame.vars) {
        if (isCollection(val) && (val.kind === 'queue' || val.kind === 'stack')) {
          for (const item of val.items ?? []) {
            if (typeof item === 'string' && parseCoordKey(item)) {
              coords.push(item);
            }
          }
        }
      }
    }
    return coords;
  };

  const snapshotScopes = (): {
    scopes: ScopeSnapshot[];
    collections: CollectionSnapshot[];
  } => {
    const scopes: ScopeSnapshot[] = [];
    const collections: CollectionSnapshot[] = [];

    for (const frame of callStack) {
      const variables: Record<string, string> = {};
      for (const [k, v] of frame.vars.entries()) {
        variables[k] = formatValueShort(v);
        if (isCollection(v)) {
          if (v.kind === 'map') {
            const entries = Object.entries(v.entries ?? {});
            collections.push({
              name: callStack.length > 1 && frame !== globalFrame ? `${frame.name}.${k}` : k,
              kind: 'map',
              size: entries.length,
              preview: entries
                .slice(0, 18)
                .map(([ek, ev]) => `${ek} → ${formatPrimitive(ev)}`),
            });
          } else {
            const items = v.items ?? [];
            collections.push({
              name: callStack.length > 1 && frame !== globalFrame ? `${frame.name}.${k}` : k,
              kind: v.kind,
              size: items.length,
              preview: items.slice(0, 20).map((it) => formatPrimitive(it)),
            });
          }
        }
      }
      scopes.push({
        frameName: frame.name,
        variables,
      });
    }

    return { scopes, collections };
  };

  const recordFrame = (
    blockId: string | null,
    actionLabel: string,
    isWorldAction = false,
    logMessage?: string
  ) => {
    if (!limits.recordFullTrace) return;
    if (frames.length >= limits.maxTraceFrames && !isWorldAction) {
      return;
    }
    world.updateFrontierOverlay(extractFrontierCoords());
    const { scopes, collections } = snapshotScopes();
    frames.push({
      frameIndex: frames.length,
      blockId,
      actionLabel,
      opCount,
      spaceUsed,
      peakSpaceUsed,
      callDepth: callStack.length,
      scopes,
      collections,
      world: world.getSnapshot(),
      logMessage,
    });
  };

  const resolveVarFrame = (name: string): CallFrame => {
    for (let i = callStack.length - 1; i >= 0; i--) {
      if (callStack[i].vars.has(name)) {
        return callStack[i];
      }
    }
    return callStack[callStack.length - 1];
  };

  const getVar = (name: string): RuntimeValue => {
    for (let i = callStack.length - 1; i >= 0; i--) {
      if (callStack[i].vars.has(name)) {
        return callStack[i].vars.get(name)!;
      }
    }
    return 0;
  };

  const setVar = (name: string, value: RuntimeValue, blockId: string | null) => {
    const targetFrame = resolveVarFrame(name);
    targetFrame.vars.set(name, value);
    syncMemoryAndLimits(blockId);
  };

  const getCollection = (
    name: string,
    blockId: string | null
  ): RuntimeCollection => {
    const val = getVar(name);
    if (!isCollection(val)) {
      throw new VMAbortError(
        `變數「${name}」尚未初始化為資料結構（清單 / 佇列 / 堆疊 / 集合 / 字典）。請先使用「建立資料結構」積木。`,
        'runtime',
        blockId
      );
    }
    return val;
  };

  // Record initial state (Frame 0)
  recordFrame(null, '初始狀態（準備執行）', true);

  const evalExpr = (expr: ExprNode): RuntimeValue => {
    tickOp(expr.blockId, 1);

    switch (expr.kind) {
      case 'literal':
        return expr.value;

      case 'var':
        return getVar(expr.name);

      case 'unary': {
        const val = evalExpr(expr.operand);
        if (expr.op === 'not') return !toTruthy(val);
        return -toNumber(val, expr.blockId);
      }

      case 'binary': {
        if (expr.op === 'and') {
          const left = evalExpr(expr.left);
          if (!toTruthy(left)) return false;
          return toTruthy(evalExpr(expr.right));
        }
        if (expr.op === 'or') {
          const left = evalExpr(expr.left);
          if (toTruthy(left)) return true;
          return toTruthy(evalExpr(expr.right));
        }
        const l = evalExpr(expr.left);
        const r = evalExpr(expr.right);
        switch (expr.op) {
          case '==':
            return l === r;
          case '!=':
            return l !== r;
          case '+':
            if (typeof l === 'string' || typeof r === 'string') {
              return `${isPrimitive(l) ? (l ?? '') : formatValueShort(l)}${
                isPrimitive(r) ? (r ?? '') : formatValueShort(r)
              }`;
            }
            return toNumber(l, expr.blockId) + toNumber(r, expr.blockId);
          case '-':
            return toNumber(l, expr.blockId) - toNumber(r, expr.blockId);
          case '*':
            return toNumber(l, expr.blockId) * toNumber(r, expr.blockId);
          case '/': {
            const denom = toNumber(r, expr.blockId);
            if (denom === 0) {
              throw new VMAbortError('數學錯誤：除以 0', 'runtime', expr.blockId);
            }
            return toNumber(l, expr.blockId) / denom;
          }
          case '%': {
            const denom = toNumber(r, expr.blockId);
            if (denom === 0) {
              throw new VMAbortError('數學錯誤：取餘數除以 0', 'runtime', expr.blockId);
            }
            return toNumber(l, expr.blockId) % denom;
          }
          case '<':
            return toNumber(l, expr.blockId) < toNumber(r, expr.blockId);
          case '<=':
            return toNumber(l, expr.blockId) <= toNumber(r, expr.blockId);
          case '>':
            return toNumber(l, expr.blockId) > toNumber(r, expr.blockId);
          case '>=':
            return toNumber(l, expr.blockId) >= toNumber(r, expr.blockId);
        }
        return false;
      }

      case 'sensor_rel':
        return world.canMoveRel(expr.relDir);

      case 'sensor_state': {
        switch (expr.sensor) {
          case 'at_goal':
            return (
              world.robot.x === world.goal.x && world.robot.y === world.goal.y
            );
          case 'has_item_here':
            return world.hasCollectibleHere();
          case 'has_locked_door_ahead':
            return world.hasLockedDoorAhead();
          case 'has_laser_ahead':
            return world.hasActiveLaserAhead();
          case 'has_switch_here':
            return world.hasSwitchHere();
          case 'has_portal_here':
            return world.hasPortalHere();
          case 'beacon_here':
            return world.beaconOrderHere();
          case 'robot_x':
            return world.robot.x;
          case 'robot_y':
            return world.robot.y;
          case 'robot_coord':
            return coordKey(world.robot.x, world.robot.y);
          case 'robot_dir':
            return world.robot.dir;
          case 'goal_x':
            return world.goal.x;
          case 'goal_y':
            return world.goal.y;
          case 'goal_coord':
            return coordKey(world.goal.x, world.goal.y);
          case 'remaining_energy':
            return world.robot.energy;
          case 'crystals_collected':
            return world.robot.crystalsCollected;
          case 'crystals_required':
            return world.objectives.requiredCrystals;
          case 'next_beacon':
            return world.robot.nextBeaconToActivate;
          case 'map_width':
            return world.width;
          case 'map_height':
            return world.height;
        }
        return 0;
      }

      case 'coord_op': {
        if (expr.op === 'make') {
          const x = Math.trunc(toNumber(evalExpr(expr.a), expr.blockId));
          const y = Math.trunc(
            toNumber(expr.b ? evalExpr(expr.b) : 0, expr.blockId)
          );
          return coordKey(x, y);
        }
        const raw = String(evalExpr(expr.a));
        const parsed = parseCoordKey(raw);
        if (!parsed) {
          throw new VMAbortError(
            `無效的座標字串格式：「${raw}」，預期為 "x,y"`,
            'runtime',
            expr.blockId
          );
        }
        if (expr.op === 'x') return parsed.x;
        if (expr.op === 'y') return parsed.y;
        const dirVal = String(expr.b ? evalExpr(expr.b) : 'N').toUpperCase();
        if (
          dirVal !== 'N' &&
          dirVal !== 'E' &&
          dirVal !== 'S' &&
          dirVal !== 'W'
        ) {
          throw new VMAbortError(
            `無效的方位：「${dirVal}」，預期為 N / E / S / W`,
            'runtime',
            expr.blockId
          );
        }
        const delta = dirDelta(dirVal as Direction);
        return coordKey(parsed.x + delta.dx, parsed.y + delta.dy);
      }

      case 'radar': {
        const cStr = String(evalExpr(expr.coord));
        const parsed = parseCoordKey(cStr);
        if (!parsed) return expr.mode === 'walkable' ? false : expr.mode === 'cost' ? 999 : 'wall';
        if (expr.mode === 'walkable') {
          return world.inspectWalkable(parsed.x, parsed.y);
        }
        if (expr.mode === 'cost') {
          return world.inspectCost(parsed.x, parsed.y);
        }
        return world.inspectFeature(parsed.x, parsed.y);
      }

      case 'ds_query': {
        const col = getCollection(expr.varName, expr.blockId);
        switch (expr.op) {
          case 'size':
            return col.kind === 'map'
              ? Object.keys(col.entries ?? {}).length
              : (col.items?.length ?? 0);
          case 'is_empty':
            return col.kind === 'map'
              ? Object.keys(col.entries ?? {}).length === 0
              : (col.items?.length ?? 0) === 0;
          case 'peek': {
            const items = col.items ?? [];
            if (items.length === 0) return null;
            return col.kind === 'queue' ? items[0] : items[items.length - 1];
          }
          case 'pop': {
            const items = col.items ?? [];
            if (items.length === 0) {
              throw new VMAbortError(
                `資料結構「${expr.varName}」已空，無法取出元素（pop / dequeue）！請先檢查是否為空。`,
                'runtime',
                expr.blockId
              );
            }
            const val = col.kind === 'queue' ? items.shift()! : items.pop()!;
            syncMemoryAndLimits(expr.blockId);
            return val;
          }
          case 'has': {
            const target = expr.keyOrIndex ? evalExpr(expr.keyOrIndex) : null;
            if (!isPrimitive(target)) return false;
            if (col.kind === 'map') {
              return Object.prototype.hasOwnProperty.call(
                col.entries ?? {},
                String(target)
              );
            }
            return (col.items ?? []).includes(target);
          }
          case 'get': {
            const key = expr.keyOrIndex ? evalExpr(expr.keyOrIndex) : 0;
            if (col.kind === 'map') {
              const k = String(key);
              return Object.prototype.hasOwnProperty.call(col.entries ?? {}, k)
                ? col.entries![k]
                : null;
            }
            const idx = Math.trunc(toNumber(key, expr.blockId));
            const items = col.items ?? [];
            if (idx < 0 || idx >= items.length) {
              throw new VMAbortError(
                `清單「${expr.varName}」索引超出範圍：索引 ${idx}（目前長度 ${items.length}）`,
                'runtime',
                expr.blockId
              );
            }
            return items[idx];
          }
        }
        return null;
      }

      case 'call_expr':
        return invokeFunction(expr.fnName, expr.args, expr.blockId);
    }
  };

  const invokeFunction = (
    fnName: string,
    argExprs: ExprNode[],
    blockId: string | null
  ): RuntimeValue => {
    const fn = program.functions[fnName];
    if (!fn) {
      throw new VMAbortError(
        `找不到名稱為「${fnName}」的函式定義`,
        'runtime',
        blockId
      );
    }
    const argValues = argExprs.map((a) => evalExpr(a));
    if (callStack.length + 1 > limits.maxCallDepth) {
      throw new VMAbortError(
        `函式呼叫深度超過上限（${limits.maxCallDepth} 層）！請檢查遞迴函式是否缺少終止條件。`,
        'limit',
        blockId,
        'call_depth'
      );
    }
    const frameVars = new Map<string, RuntimeValue>();
    fn.params.forEach((param, idx) => {
      frameVars.set(param, idx < argValues.length ? argValues[idx] : 0);
    });
    callStack.push({
      name: `函式 ${fnName}`,
      vars: frameVars,
    });
    if (callStack.length > maxCallDepthReached) {
      maxCallDepthReached = callStack.length;
    }
    syncMemoryAndLimits(blockId);
    recordFrame(
      fn.blockId ?? blockId,
      `呼叫函式 ${fnName}(${argValues.map(formatValueShort).join(', ')})`
    );

    let returnVal: RuntimeValue = null;
    try {
      execBlock(fn.body);
    } catch (sig) {
      if (sig instanceof ReturnSignal) {
        returnVal = sig.value;
      } else {
        throw sig;
      }
    } finally {
      callStack.pop();
      syncMemoryAndLimits(blockId);
    }
    return returnVal;
  };

  const handleWorldPostAction = (
    blockId: string | null,
    label: string,
    log?: string
  ) => {
    if (world.robot.stepsTaken > limits.maxWorldSteps) {
      recordFrame(blockId, label, true, log);
      throw new VMAbortError(
        `超過角色行動步數上限（${limits.maxWorldSteps} 步）`,
        'limit',
        blockId,
        'world_steps'
      );
    }
    recordFrame(blockId, label, true, log);
    if (world.status === 'failed' || world.status === 'won') {
      throw new VMAbortError(
        world.failureReason ?? '關卡結束',
        'world_end',
        blockId
      );
    }
  };

  const execStmt = (stmt: StmtNode): void => {
    tickOp(stmt.blockId, 1);

    switch (stmt.kind) {
      case 'action': {
        let res;
        switch (stmt.action) {
          case 'move_forward':
            res = world.moveForward();
            break;
          case 'turn_left':
            res = world.turnLeft();
            break;
          case 'turn_right':
            res = world.turnRight();
            break;
          case 'pick_up':
            res = world.pickUp();
            break;
          case 'unlock_door':
            res = world.unlockDoorAhead();
            break;
          case 'toggle_switch':
            res = world.toggleSwitch();
            break;
          case 'use_portal':
            res = world.usePortal();
            break;
          case 'activate_beacon':
            res = world.activateBeacon();
            break;
        }
        handleWorldPostAction(stmt.blockId, res.label, res.log);
        return;
      }

      case 'move_cardinal': {
        const rawDir =
          typeof stmt.dir === 'string'
            ? stmt.dir
            : String(evalExpr(stmt.dir)).toUpperCase();
        if (
          rawDir !== 'N' &&
          rawDir !== 'E' &&
          rawDir !== 'S' &&
          rawDir !== 'W'
        ) {
          throw new VMAbortError(
            `無效的移動方位：「${rawDir}」`,
            'runtime',
            stmt.blockId
          );
        }
        const res = world.moveCardinal(rawDir as Direction);
        handleWorldPostAction(stmt.blockId, res.label, res.log);
        return;
      }

      case 'move_to_coord': {
        const raw = String(evalExpr(stmt.coord));
        const parsed = parseCoordKey(raw);
        if (!parsed) {
          throw new VMAbortError(
            `移動目標座標格式錯誤：「${raw}」`,
            'runtime',
            stmt.blockId
          );
        }
        const res = world.moveToNeighborCoord(parsed.x, parsed.y);
        handleWorldPostAction(stmt.blockId, res.label, res.log);
        return;
      }

      case 'mark_path': {
        const raw = String(evalExpr(stmt.coord));
        const parsed = parseCoordKey(raw);
        if (parsed) {
          world.markPathCell(parsed.x, parsed.y);
          recordFrame(stmt.blockId, `標記規劃路徑格 (${parsed.x}, ${parsed.y})`);
        }
        return;
      }

      case 'log': {
        const val = evalExpr(stmt.message);
        const text = isPrimitive(val) ? String(val ?? '') : formatValueShort(val);
        recordFrame(stmt.blockId, `輸出訊息：${text}`, false, text);
        return;
      }

      case 'set_var': {
        const val = evalExpr(stmt.value);
        setVar(stmt.varName, val, stmt.blockId);
        recordFrame(
          stmt.blockId,
          `設定變數 ${stmt.varName} = ${formatValueShort(val)}`
        );
        return;
      }

      case 'change_var': {
        const curr = toNumber(getVar(stmt.varName), stmt.blockId);
        const delta = toNumber(evalExpr(stmt.delta), stmt.blockId);
        const next = curr + delta;
        setVar(stmt.varName, next, stmt.blockId);
        recordFrame(
          stmt.blockId,
          `變更變數 ${stmt.varName} (${delta >= 0 ? '+' : ''}${delta}) → ${next}`
        );
        return;
      }

      case 'ds_init': {
        const col: RuntimeCollection =
          stmt.dsKind === 'map'
            ? { kind: 'map', entries: {} }
            : { kind: stmt.dsKind, items: [] };
        setVar(stmt.varName, col, stmt.blockId);
        recordFrame(
          stmt.blockId,
          `初始化資料結構 ${stmt.varName} 為 ${formatValueShort(col)}`
        );
        return;
      }

      case 'ds_mutate': {
        const col = getCollection(stmt.varName, stmt.blockId);
        if (stmt.op === 'clear') {
          if (col.kind === 'map') col.entries = {};
          else col.items = [];
          syncMemoryAndLimits(stmt.blockId);
          recordFrame(stmt.blockId, `清空資料結構 ${stmt.varName}`);
          return;
        }
        if (stmt.op === 'push') {
          const val = stmt.value ? evalExpr(stmt.value) : null;
          if (!isPrimitive(val)) {
            throw new VMAbortError(
              '資料結構元素必須為基本型別（數字、字串、座標或布林值）',
              'runtime',
              stmt.blockId
            );
          }
          if (col.kind === 'map') {
            throw new VMAbortError(
              `字典「${stmt.varName}」請使用「設定鍵值」積木`,
              'runtime',
              stmt.blockId
            );
          }
          if (col.kind === 'set') {
            if (!col.items!.includes(val)) {
              col.items!.push(val);
            }
          } else {
            col.items!.push(val);
          }
          syncMemoryAndLimits(stmt.blockId);
          recordFrame(
            stmt.blockId,
            `${stmt.varName} 加入元素 ${formatPrimitive(val)}（大小 ${col.items!.length}）`
          );
          return;
        }
        if (stmt.op === 'set_at') {
          const keyVal = stmt.keyOrIndex ? evalExpr(stmt.keyOrIndex) : 0;
          const val = stmt.value ? evalExpr(stmt.value) : null;
          if (!isPrimitive(val)) {
            throw new VMAbortError(
              '資料結構元素必須為基本型別',
              'runtime',
              stmt.blockId
            );
          }
          if (col.kind === 'map') {
            col.entries![String(keyVal)] = val;
            syncMemoryAndLimits(stmt.blockId);
            recordFrame(
              stmt.blockId,
              `字典 ${stmt.varName}[${String(keyVal)}] = ${formatPrimitive(val)}`
            );
            return;
          }
          if (col.kind === 'list') {
            const idx = Math.trunc(toNumber(keyVal, stmt.blockId));
            if (idx < 0 || idx > col.items!.length) {
              throw new VMAbortError(
                `清單索引超出範圍：${idx}`,
                'runtime',
                stmt.blockId
              );
            }
            if (idx === col.items!.length) col.items!.push(val);
            else col.items![idx] = val;
            syncMemoryAndLimits(stmt.blockId);
            recordFrame(
              stmt.blockId,
              `清單 ${stmt.varName}[${idx}] = ${formatPrimitive(val)}`
            );
            return;
          }
          throw new VMAbortError(
            `資料結構「${stmt.varName}」不支援索引寫入`,
            'runtime',
            stmt.blockId
          );
        }
        if (stmt.op === 'delete_key') {
          const keyVal = stmt.keyOrIndex ? evalExpr(stmt.keyOrIndex) : null;
          if (col.kind === 'map') {
            delete col.entries![String(keyVal)];
          } else if (isPrimitive(keyVal)) {
            const idx = (col.items ?? []).indexOf(keyVal);
            if (idx >= 0) col.items!.splice(idx, 1);
          }
          syncMemoryAndLimits(stmt.blockId);
          recordFrame(stmt.blockId, `從 ${stmt.varName} 移除 ${String(keyVal)}`);
          return;
        }
        return;
      }

      case 'if': {
        for (let i = 0; i < stmt.branches.length; i++) {
          const br = stmt.branches[i];
          const cond = toTruthy(evalExpr(br.condition));
          recordFrame(
            br.blockId ?? stmt.blockId,
            `條件判斷 (#${i + 1}) → ${cond ? '成立 (true)' : '不成立 (false)'}`
          );
          if (cond) {
            execBlock(br.body);
            return;
          }
        }
        if (stmt.elseBody && stmt.elseBody.length > 0) {
          recordFrame(stmt.blockId, '進入否則 (else) 分支');
          execBlock(stmt.elseBody);
        }
        return;
      }

      case 'repeat_times': {
        const times = Math.max(
          0,
          Math.trunc(toNumber(evalExpr(stmt.count), stmt.blockId))
        );
        for (let i = 0; i < times; i++) {
          tickOp(stmt.blockId, 1);
          recordFrame(stmt.blockId, `重複計數迴圈（第 ${i + 1} / ${times} 次）`);
          try {
            execBlock(stmt.body);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }

      case 'while': {
        let iter = 0;
        while (true) {
          tickOp(stmt.blockId, 1);
          const rawCond = toTruthy(evalExpr(stmt.condition));
          const keepGoing = stmt.until ? !rawCond : rawCond;
          iter += 1;
          recordFrame(
            stmt.blockId,
            `${stmt.until ? '重複直到' : '當條件成立重複'}（第 ${iter} 次檢查 → ${
              keepGoing ? '繼續' : '結束迴圈'
            }）`
          );
          if (!keepGoing) break;
          try {
            execBlock(stmt.body);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }

      case 'for_range': {
        const start = Math.trunc(toNumber(evalExpr(stmt.from), stmt.blockId));
        const end = Math.trunc(toNumber(evalExpr(stmt.to), stmt.blockId));
        const rawStep = Math.trunc(toNumber(evalExpr(stmt.step), stmt.blockId));
        const step = rawStep === 0 ? (start <= end ? 1 : -1) : Math.abs(rawStep) * (start <= end ? 1 : -1);

        for (
          let cur = start;
          step > 0 ? cur <= end : cur >= end;
          cur += step
        ) {
          tickOp(stmt.blockId, 1);
          setVar(stmt.varName, cur, stmt.blockId);
          recordFrame(stmt.blockId, `計數迴圈 ${stmt.varName} = ${cur}`);
          try {
            execBlock(stmt.body);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }

      case 'for_each_dir': {
        const dirs: Direction[] = ['N', 'E', 'S', 'W'];
        for (const d of dirs) {
          tickOp(stmt.blockId, 1);
          setVar(stmt.varName, d, stmt.blockId);
          recordFrame(stmt.blockId, `對方位 ${stmt.varName} = ${d}`);
          try {
            execBlock(stmt.body);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }

      case 'call_stmt': {
        invokeFunction(stmt.fnName, stmt.args, stmt.blockId);
        return;
      }

      case 'return': {
        const val = stmt.value ? evalExpr(stmt.value) : null;
        recordFrame(stmt.blockId, `函式回傳 ${formatValueShort(val)}`);
        throw new ReturnSignal(val);
      }

      case 'break':
        recordFrame(stmt.blockId, '跳出迴圈 (break)');
        throw new BreakSignal();

      case 'continue':
        recordFrame(stmt.blockId, '繼續下一輪迴圈 (continue)');
        throw new ContinueSignal();
    }
  };

  const execBlock = (stmts: StmtNode[]): void => {
    for (const s of stmts) {
      execStmt(s);
    }
  };

  let abortErr: VMAbortError | null = null;
  try {
    execBlock(program.main);
  } catch (err) {
    if (err instanceof VMAbortError) {
      abortErr = err;
    } else if (err instanceof BreakSignal || err instanceof ContinueSignal) {
      abortErr = new VMAbortError(
        '跳出迴圈積木只能放在迴圈內部使用',
        'runtime',
        lastBlockId
      );
    } else if (err instanceof ReturnSignal) {
      // Top-level return cleanly exits program
    } else {
      abortErr = new VMAbortError(
        err instanceof Error ? err.message : '未知執行期錯誤',
        'runtime',
        lastBlockId
      );
    }
  }

  const elapsedMs = Math.round((performance.now() - startTime) * 100) / 100;
  world.checkWinCondition();
  const finalWorld = world.getSnapshot();
  const energyUsed = Math.max(0, level.objectives.maxEnergy - finalWorld.robot.energy);

  if (finalWorld.status === 'won') {
    recordFrame(
      lastBlockId,
      `通關成功！共耗費 ${opCount} 次操作、${finalWorld.robot.stepsTaken} 步行動`,
      true
    );
    return {
      outcome: 'won',
      passed: true,
      message: `恭喜通關！角色完成所有任務目標，共執行 ${opCount} 次運算操作、移動 ${finalWorld.robot.stepsTaken} 步，峰值空間 ${peakSpaceUsed} 單位。`,
      totalOps: opCount,
      worldSteps: finalWorld.robot.stepsTaken,
      energyUsed,
      remainingEnergy: finalWorld.robot.energy,
      peakSpaceUsed,
      finalSpaceUsed: spaceUsed,
      maxCallDepthReached,
      elapsedMs,
      frames,
      finalWorld,
    };
  }

  if (abortErr && abortErr.kind === 'limit') {
    recordFrame(abortErr.blockId, `資源限制中止：${abortErr.message}`, true);
    return {
      outcome: 'resource_limit',
      passed: false,
      message: abortErr.message,
      errorDetail: abortErr.message,
      errorBlockId: abortErr.blockId,
      totalOps: opCount,
      worldSteps: finalWorld.robot.stepsTaken,
      energyUsed,
      remainingEnergy: finalWorld.robot.energy,
      peakSpaceUsed,
      finalSpaceUsed: spaceUsed,
      maxCallDepthReached,
      elapsedMs,
      limitHit: abortErr.limitHit,
      frames,
      finalWorld,
    };
  }

  if (abortErr && abortErr.kind === 'runtime') {
    recordFrame(abortErr.blockId, `程式錯誤：${abortErr.message}`, true);
    return {
      outcome: 'runtime_error',
      passed: false,
      message: abortErr.message,
      errorDetail: abortErr.message,
      errorBlockId: abortErr.blockId,
      totalOps: opCount,
      worldSteps: finalWorld.robot.stepsTaken,
      energyUsed,
      remainingEnergy: finalWorld.robot.energy,
      peakSpaceUsed,
      finalSpaceUsed: spaceUsed,
      maxCallDepthReached,
      elapsedMs,
      frames,
      finalWorld,
    };
  }

  if (finalWorld.status === 'failed') {
    const msg = finalWorld.failureReason ?? '行動失敗';
    return {
      outcome: 'failed_world',
      passed: false,
      message: msg,
      errorDetail: msg,
      errorBlockId: abortErr?.blockId ?? lastBlockId,
      totalOps: opCount,
      worldSteps: finalWorld.robot.stepsTaken,
      energyUsed,
      remainingEnergy: finalWorld.robot.energy,
      peakSpaceUsed,
      finalSpaceUsed: spaceUsed,
      maxCallDepthReached,
      elapsedMs,
      frames,
      finalWorld,
    };
  }

  const incompleteMsg = world.getIncompleteReason();
  recordFrame(lastBlockId, incompleteMsg, true);
  return {
    outcome: 'incomplete_objectives',
    passed: false,
    message: incompleteMsg,
    errorDetail: incompleteMsg,
    errorBlockId: lastBlockId,
    totalOps: opCount,
    worldSteps: finalWorld.robot.stepsTaken,
    energyUsed,
    remainingEnergy: finalWorld.robot.energy,
    peakSpaceUsed,
    finalSpaceUsed: spaceUsed,
    maxCallDepthReached,
    elapsedMs,
    frames,
    finalWorld,
  };
}
