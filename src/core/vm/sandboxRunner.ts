import type { ExecutionResult, LevelDefinition, ResourceLimits } from '../types';
import { WorldSimulator } from '../worldSimulator';
import type { ProgramAST } from './astTypes';
import { DEFAULT_RESOURCE_LIMITS, executeProgram } from './interpreter';
import type {
  SandboxWorkerRequest,
  SandboxWorkerResponse,
} from './sandbox.worker';
import SandboxWorker from './sandbox.worker?worker';

let sharedWorker: Worker | null = null;

function getOrCreateSandboxWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new SandboxWorker();
  }
  return sharedWorker;
}

function resetSandboxWorker(): void {
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
}

function sanitizeClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

export async function runInSandbox(
  program: ProgramAST,
  level: LevelDefinition,
  limits?: Partial<ResourceLimits>
): Promise<ExecutionResult> {
  const mergedLimits: ResourceLimits = {
    ...DEFAULT_RESOURCE_LIMITS,
    maxWorldSteps: level.objectives.maxSteps,
    ...limits,
  };

  if (typeof Worker === 'undefined') {
    return executeProgram(program, level, mergedLimits);
  }

  return new Promise<ExecutionResult>((resolve) => {
    const requestId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let worker: Worker;
    try {
      worker = getOrCreateSandboxWorker();
    } catch {
      // Fallback to quota-enforced VM if Worker creation is blocked by host environment
      resolve(executeProgram(sanitizeClone(program), sanitizeClone(level), mergedLimits));
      return;
    }

    const watchdogMs = mergedLimits.maxTimeMs + 1200;

    const cleanupListeners = () => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
    };

    const timer = window.setTimeout(() => {
      cleanupListeners();
      resetSandboxWorker();
      const sim = new WorldSimulator(level);
      resolve({
        outcome: 'resource_limit',
        passed: false,
        message: `沙盒看門狗強制中止：執行超過硬體保護時限（${watchdogMs} ms）。`,
        errorDetail: 'Web Worker 隔離沙盒已強制終止執行緒並重建新沙盒。',
        totalOps: mergedLimits.maxOps,
        worldSteps: 0,
        energyUsed: 0,
        remainingEnergy: level.objectives.maxEnergy,
        peakSpaceUsed: 1,
        finalSpaceUsed: 1,
        maxCallDepthReached: 1,
        elapsedMs: watchdogMs,
        limitHit: 'timeout',
        frames: [],
        finalWorld: sim.getSnapshot(),
      });
    }, watchdogMs);

    const onMessage = (ev: MessageEvent<SandboxWorkerResponse>) => {
      const msg = ev.data;
      if (!msg || msg.requestId !== requestId) return;
      if (msg.kind === 'single_done' && msg.result) {
        window.clearTimeout(timer);
        cleanupListeners();
        resolve(msg.result);
      } else if (msg.kind === 'error') {
        window.clearTimeout(timer);
        cleanupListeners();
        const sim = new WorldSimulator(level);
        resolve({
          outcome: 'runtime_error',
          passed: false,
          message: msg.error ?? '沙盒執行失敗',
          totalOps: 0,
          worldSteps: 0,
          energyUsed: 0,
          remainingEnergy: level.objectives.maxEnergy,
          peakSpaceUsed: 1,
          finalSpaceUsed: 1,
          maxCallDepthReached: 1,
          elapsedMs: 0,
          frames: [],
          finalWorld: sim.getSnapshot(),
        });
      }
    };

    const onError = () => {
      window.clearTimeout(timer);
      cleanupListeners();
      resetSandboxWorker();
      // Execute with identical strict resource quotas so gameplay never breaks on restricted webviews
      resolve(
        executeProgram(
          sanitizeClone(program),
          sanitizeClone(level),
          mergedLimits
        )
      );
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);

    const payload: SandboxWorkerRequest = sanitizeClone({
      requestId,
      kind: 'single',
      program,
      level,
      limits: mergedLimits,
    });
    worker.postMessage(payload);
  });
}

export async function runBatchInSandbox(
  program: ProgramAST,
  levels: LevelDefinition[],
  limits?: Partial<ResourceLimits>,
  onProgress?: (completed: number, total: number) => void
): Promise<ExecutionResult[]> {
  const mergedLimits: Partial<ResourceLimits> = {
    ...DEFAULT_RESOURCE_LIMITS,
    ...limits,
    recordFullTrace: false,
  };

  const runDirectFallback = () => {
    const cleanProg = sanitizeClone(program);
    return levels.map((lvl, idx) => {
      const res = executeProgram(cleanProg, sanitizeClone(lvl), mergedLimits);
      onProgress?.(idx + 1, levels.length);
      return res;
    });
  };

  if (typeof Worker === 'undefined') {
    return runDirectFallback();
  }

  return new Promise<ExecutionResult[]>((resolve, reject) => {
    const requestId = `batch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let worker: Worker;
    try {
      worker = getOrCreateSandboxWorker();
    } catch {
      resolve(runDirectFallback());
      return;
    }

    const watchdogMs = Math.max(
      10000,
      levels.length * (mergedLimits.maxTimeMs ?? 800) + 3000
    );

    const cleanupListeners = () => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
    };

    const timer = window.setTimeout(() => {
      cleanupListeners();
      resetSandboxWorker();
      reject(
        new Error(
          `批次經驗分析超過總安全時限（${watchdogMs} ms），已中止並重置沙盒執行緒。`
        )
      );
    }, watchdogMs);

    const onMessage = (ev: MessageEvent<SandboxWorkerResponse>) => {
      const msg = ev.data;
      if (!msg || msg.requestId !== requestId) return;
      if (msg.kind === 'batch_progress') {
        onProgress?.(msg.completedCount ?? 0, msg.totalCount ?? levels.length);
      } else if (msg.kind === 'batch_done' && msg.results) {
        window.clearTimeout(timer);
        cleanupListeners();
        resolve(msg.results);
      } else if (msg.kind === 'error') {
        window.clearTimeout(timer);
        cleanupListeners();
        reject(new Error(msg.error ?? '批次執行失敗'));
      }
    };

    const onError = () => {
      window.clearTimeout(timer);
      cleanupListeners();
      resetSandboxWorker();
      resolve(runDirectFallback());
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);

    const payload: SandboxWorkerRequest = sanitizeClone({
      requestId,
      kind: 'batch',
      program,
      levels,
      limits: mergedLimits,
    });
    worker.postMessage(payload);
  });
}
