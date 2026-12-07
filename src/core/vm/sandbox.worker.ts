import type { LevelDefinition, ResourceLimits } from '../types';
import type { ProgramAST } from './astTypes';
import { executeProgram } from './interpreter';

export interface SandboxWorkerRequest {
  requestId: string;
  kind: 'single' | 'batch';
  program: ProgramAST;
  level?: LevelDefinition;
  levels?: LevelDefinition[];
  limits?: Partial<ResourceLimits>;
}

export interface SandboxWorkerResponse {
  requestId: string;
  kind: 'single_done' | 'batch_progress' | 'batch_done' | 'error';
  result?: ReturnType<typeof executeProgram>;
  results?: Array<ReturnType<typeof executeProgram>>;
  completedCount?: number;
  totalCount?: number;
  error?: string;
}

const workerScope = globalThis as unknown as {
  onmessage: ((ev: MessageEvent<SandboxWorkerRequest>) => void) | null;
  postMessage: (msg: SandboxWorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<SandboxWorkerRequest>) => {
  const req = event.data;
  try {
    if (req.kind === 'single' && req.level) {
      const result = executeProgram(req.program, req.level, req.limits);
      workerScope.postMessage({
        requestId: req.requestId,
        kind: 'single_done',
        result,
      });
      return;
    }

    if (req.kind === 'batch' && req.levels) {
      const results: Array<ReturnType<typeof executeProgram>> = [];
      const total = req.levels.length;
      for (let i = 0; i < total; i++) {
        const res = executeProgram(req.program, req.levels[i], {
          ...req.limits,
          recordFullTrace: false,
        });
        results.push(res);
        if ((i + 1) % 3 === 0 || i + 1 === total) {
          workerScope.postMessage({
            requestId: req.requestId,
            kind: 'batch_progress',
            completedCount: i + 1,
            totalCount: total,
          });
        }
      }
      workerScope.postMessage({
        requestId: req.requestId,
        kind: 'batch_done',
        results,
      });
    }
  } catch (err) {
    workerScope.postMessage({
      requestId: req.requestId,
      kind: 'error',
      error: err instanceof Error ? err.message : '沙盒執行器發生未預期錯誤',
    });
  }
};
