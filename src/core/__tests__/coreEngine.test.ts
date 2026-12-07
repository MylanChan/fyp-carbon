import { describe, expect, it } from 'vitest';
import {
  estimateGrowthTrend,
  runEmpiricalAnalysis,
} from '../analysis/empiricalAnalyzer';
import { CAMPAIGN_LEVELS } from '../levels/campaignLevels';
import { verifyLevelCompletable } from '../pcg/missionVerifier';
import {
  formatPCGRecipe,
  generatePCGLevel,
  parsePCGRecipe,
} from '../pcg/wfcGenerator';
import type { MissionType } from '../types';
import type { ProgramAST } from '../vm/astTypes';
import { executeProgram } from '../vm/interpreter';

// Reusable general BFS AST program using Queue + Visited Set + Parent Map + Path Stack
const BFS_SHORTEST_PATH_AST: ProgramAST = {
  functions: {},
  main: [
    { kind: 'ds_init', varName: 'queue', dsKind: 'queue', blockId: 'b_init_q' },
    { kind: 'ds_init', varName: 'visited', dsKind: 'set', blockId: 'b_init_v' },
    { kind: 'ds_init', varName: 'parent', dsKind: 'map', blockId: 'b_init_p' },
    {
      kind: 'set_var',
      varName: 'startCoord',
      value: { kind: 'sensor_state', sensor: 'robot_coord', blockId: 'b_sc' },
      blockId: 'b_set_start',
    },
    {
      kind: 'set_var',
      varName: 'goalCoord',
      value: { kind: 'sensor_state', sensor: 'goal_coord', blockId: 'b_gc' },
      blockId: 'b_set_goal',
    },
    {
      kind: 'ds_mutate',
      op: 'push',
      varName: 'queue',
      value: { kind: 'var', name: 'startCoord', blockId: null },
      blockId: 'b_enq_start',
    },
    {
      kind: 'ds_mutate',
      op: 'push',
      varName: 'visited',
      value: { kind: 'var', name: 'startCoord', blockId: null },
      blockId: 'b_vis_start',
    },
    {
      kind: 'while',
      until: true,
      condition: {
        kind: 'ds_query',
        op: 'is_empty',
        varName: 'queue',
        blockId: 'b_q_empty',
      },
      blockId: 'b_bfs_loop',
      body: [
        {
          kind: 'set_var',
          varName: 'cur',
          value: {
            kind: 'ds_query',
            op: 'pop',
            varName: 'queue',
            blockId: 'b_deq',
          },
          blockId: 'b_set_cur',
        },
        {
          kind: 'if',
          blockId: 'b_check_goal',
          branches: [
            {
              blockId: 'b_if_goal',
              condition: {
                kind: 'binary',
                op: '==',
                left: { kind: 'var', name: 'cur', blockId: null },
                right: { kind: 'var', name: 'goalCoord', blockId: null },
                blockId: null,
              },
              body: [{ kind: 'break', blockId: 'b_break_found' }],
            },
          ],
        },
        {
          kind: 'for_each_dir',
          varName: 'd',
          blockId: 'b_each_dir',
          body: [
            {
              kind: 'set_var',
              varName: 'nxt',
              value: {
                kind: 'coord_op',
                op: 'neighbor',
                a: { kind: 'var', name: 'cur', blockId: null },
                b: { kind: 'var', name: 'd', blockId: null },
                blockId: null,
              },
              blockId: 'b_set_nxt',
            },
            {
              kind: 'if',
              blockId: 'b_if_valid_nb',
              branches: [
                {
                  blockId: null,
                  condition: {
                    kind: 'binary',
                    op: 'and',
                    left: {
                      kind: 'binary',
                      op: '==',
                      left: {
                        kind: 'radar',
                        mode: 'cost',
                        coord: { kind: 'var', name: 'nxt', blockId: null },
                        blockId: null,
                      },
                      right: { kind: 'literal', value: 1, blockId: null },
                      blockId: null,
                    },
                    right: {
                      kind: 'unary',
                      op: 'not',
                      operand: {
                        kind: 'ds_query',
                        op: 'has',
                        varName: 'visited',
                        keyOrIndex: { kind: 'var', name: 'nxt', blockId: null },
                        blockId: null,
                      },
                      blockId: null,
                    },
                    blockId: null,
                  },
                  body: [
                    {
                      kind: 'ds_mutate',
                      op: 'push',
                      varName: 'visited',
                      value: { kind: 'var', name: 'nxt', blockId: null },
                      blockId: null,
                    },
                    {
                      kind: 'ds_mutate',
                      op: 'set_at',
                      varName: 'parent',
                      keyOrIndex: { kind: 'var', name: 'nxt', blockId: null },
                      value: { kind: 'var', name: 'cur', blockId: null },
                      blockId: null,
                    },
                    {
                      kind: 'ds_mutate',
                      op: 'push',
                      varName: 'queue',
                      value: { kind: 'var', name: 'nxt', blockId: null },
                      blockId: null,
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    // Reconstruct path into stack
    {
      kind: 'ds_init',
      varName: 'pathStack',
      dsKind: 'stack',
      blockId: 'b_init_path',
    },
    {
      kind: 'set_var',
      varName: 'stepNode',
      value: { kind: 'var', name: 'goalCoord', blockId: null },
      blockId: null,
    },
    {
      kind: 'while',
      until: false,
      condition: {
        kind: 'binary',
        op: 'and',
        left: {
          kind: 'ds_query',
          op: 'has',
          varName: 'parent',
          keyOrIndex: { kind: 'var', name: 'stepNode', blockId: null },
          blockId: null,
        },
        right: {
          kind: 'binary',
          op: '!=',
          left: { kind: 'var', name: 'stepNode', blockId: null },
          right: { kind: 'var', name: 'startCoord', blockId: null },
          blockId: null,
        },
        blockId: null,
      },
      blockId: 'b_reconstruct_loop',
      body: [
        {
          kind: 'ds_mutate',
          op: 'push',
          varName: 'pathStack',
          value: { kind: 'var', name: 'stepNode', blockId: null },
          blockId: null,
        },
        {
          kind: 'mark_path',
          coord: { kind: 'var', name: 'stepNode', blockId: null },
          blockId: null,
        },
        {
          kind: 'set_var',
          varName: 'stepNode',
          value: {
            kind: 'ds_query',
            op: 'get',
            varName: 'parent',
            keyOrIndex: { kind: 'var', name: 'stepNode', blockId: null },
            blockId: null,
          },
          blockId: null,
        },
      ],
    },
    // Walk along reconstructed path
    {
      kind: 'while',
      until: true,
      condition: {
        kind: 'ds_query',
        op: 'is_empty',
        varName: 'pathStack',
        blockId: null,
      },
      blockId: 'b_walk_loop',
      body: [
        {
          kind: 'move_to_coord',
          coord: {
            kind: 'ds_query',
            op: 'pop',
            varName: 'pathStack',
            blockId: null,
          },
          blockId: 'b_move_step',
        },
      ],
    },
  ],
};

// General physical DFS Backtracking AST for multi-target crystal exploration + goal exit
const DFS_FULL_TRAVERSAL_AST: ProgramAST = {
  functions: {},
  main: [
    { kind: 'ds_init', varName: 'visited', dsKind: 'set', blockId: null },
    { kind: 'ds_init', varName: 'trail', dsKind: 'stack', blockId: null },
    {
      kind: 'ds_mutate',
      op: 'push',
      varName: 'visited',
      value: { kind: 'sensor_state', sensor: 'robot_coord', blockId: null },
      blockId: null,
    },
    {
      kind: 'while',
      until: false,
      condition: { kind: 'literal', value: true, blockId: null },
      blockId: null,
      body: [
        {
          kind: 'if',
          blockId: null,
          branches: [
            {
              blockId: null,
              condition: {
                kind: 'sensor_state',
                sensor: 'has_item_here',
                blockId: null,
              },
              body: [{ kind: 'action', action: 'pick_up', blockId: null }],
            },
          ],
        },
        {
          kind: 'set_var',
          varName: 'here',
          value: { kind: 'sensor_state', sensor: 'robot_coord', blockId: null },
          blockId: null,
        },
        {
          kind: 'set_var',
          varName: 'moved',
          value: { kind: 'literal', value: false, blockId: null },
          blockId: null,
        },
        {
          kind: 'for_each_dir',
          varName: 'd',
          blockId: null,
          body: [
            {
              kind: 'set_var',
              varName: 'nb',
              value: {
                kind: 'coord_op',
                op: 'neighbor',
                a: { kind: 'var', name: 'here', blockId: null },
                b: { kind: 'var', name: 'd', blockId: null },
                blockId: null,
              },
              blockId: null,
            },
            {
              kind: 'if',
              blockId: null,
              branches: [
                {
                  blockId: null,
                  condition: {
                    kind: 'binary',
                    op: 'and',
                    left: {
                      kind: 'radar',
                      mode: 'walkable',
                      coord: { kind: 'var', name: 'nb', blockId: null },
                      blockId: null,
                    },
                    right: {
                      kind: 'unary',
                      op: 'not',
                      operand: {
                        kind: 'ds_query',
                        op: 'has',
                        varName: 'visited',
                        keyOrIndex: { kind: 'var', name: 'nb', blockId: null },
                        blockId: null,
                      },
                      blockId: null,
                    },
                    blockId: null,
                  },
                  body: [
                    {
                      kind: 'ds_mutate',
                      op: 'push',
                      varName: 'trail',
                      value: { kind: 'var', name: 'here', blockId: null },
                      blockId: null,
                    },
                    {
                      kind: 'ds_mutate',
                      op: 'push',
                      varName: 'visited',
                      value: { kind: 'var', name: 'nb', blockId: null },
                      blockId: null,
                    },
                    {
                      kind: 'move_to_coord',
                      coord: { kind: 'var', name: 'nb', blockId: null },
                      blockId: null,
                    },
                    {
                      kind: 'set_var',
                      varName: 'moved',
                      value: { kind: 'literal', value: true, blockId: null },
                      blockId: null,
                    },
                    { kind: 'break', blockId: null },
                  ],
                },
              ],
            },
          ],
        },
        {
          kind: 'if',
          blockId: null,
          branches: [
            {
              blockId: null,
              condition: {
                kind: 'unary',
                op: 'not',
                operand: { kind: 'var', name: 'moved', blockId: null },
                blockId: null,
              },
              body: [
                {
                  kind: 'if',
                  blockId: null,
                  branches: [
                    {
                      blockId: null,
                      condition: {
                        kind: 'ds_query',
                        op: 'is_empty',
                        varName: 'trail',
                        blockId: null,
                      },
                      body: [{ kind: 'break', blockId: null }],
                    },
                  ],
                },
                {
                  kind: 'move_to_coord',
                  coord: {
                    kind: 'ds_query',
                    op: 'pop',
                    varName: 'trail',
                    blockId: null,
                  },
                  blockId: null,
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

describe('BlockLab Campaign & Tutorial Levels Verification', () => {
  it('verifies all 10 campaign levels are completable within energy and step budgets', () => {
    expect(CAMPAIGN_LEVELS.length).toBeGreaterThanOrEqual(10);
    for (const lvl of CAMPAIGN_LEVELS) {
      const report = verifyLevelCompletable(lvl);
      expect(report.solvable, `Level ${lvl.id} should be solvable`).toBe(true);
      expect(report.optimalSteps).toBeLessThanOrEqual(lvl.objectives.maxSteps);
      expect(report.optimalEnergy).toBeLessThanOrEqual(lvl.objectives.maxEnergy);
    }
  });

  it('ensures pathfinding tutorial levels defeat naive right-hand wall-following', () => {
    const tutBfs = CAMPAIGN_LEVELS.find((l) => l.id === 'tut-06-bfs-pathfinding')!;
    const tutDfs = CAMPAIGN_LEVELS.find((l) => l.id === 'tut-07-dfs-pathfinding')!;
    expect(verifyLevelCompletable(tutBfs).wallFollowerSolvable).toBe(false);
    expect(verifyLevelCompletable(tutDfs).wallFollowerSolvable).toBe(false);
  });

  it('solves Tutorial 06 and Challenge 10 using the general BFS Queue AST', () => {
    const tutBfs = CAMPAIGN_LEVELS.find((l) => l.id === 'tut-06-bfs-pathfinding')!;
    const chal10 = CAMPAIGN_LEVELS.find((l) => l.id === 'chal-10-cyclic-gauntlet')!;

    const res6 = executeProgram(BFS_SHORTEST_PATH_AST, tutBfs);
    expect(res6.passed).toBe(true);
    expect(res6.outcome).toBe('won');
    expect(res6.frames.length).toBeGreaterThan(10);

    const res10 = executeProgram(BFS_SHORTEST_PATH_AST, chal10);
    expect(res10.passed).toBe(true);
    expect(res10.outcome).toBe('won');
  });

  it('solves Tutorial 07 cyclic multi-crystal labyrinth using DFS Backtracking AST', () => {
    const tutDfs = CAMPAIGN_LEVELS.find((l) => l.id === 'tut-07-dfs-pathfinding')!;
    const res = executeProgram(DFS_FULL_TRAVERSAL_AST, tutDfs);
    expect(res.passed).toBe(true);
    expect(res.finalWorld.robot.crystalsCollected).toBe(4);
  });
});

describe('CG-WFC Procedural Content Generation & Verification', () => {
  it('reproduces identical maps deterministically from the same seed and recipe', () => {
    const cfg = {
      seed: 'carbon-alpha-42',
      width: 13,
      height: 13,
      difficulty: 'hard' as const,
      missionType: 'key_door_unlock' as const,
      includeMud: true,
      includePortals: true,
    };
    const lvlA = generatePCGLevel(cfg);
    const recipe = formatPCGRecipe(cfg);
    const parsed = parsePCGRecipe(recipe)!;
    const lvlB = generatePCGLevel(parsed);

    expect(lvlA.cells).toEqual(lvlB.cells);
    expect(lvlA.goal).toEqual(lvlB.goal);
    expect(lvlA.pcgMeta?.optimalSteps).toBe(lvlB.pcgMeta?.optimalSteps);
    expect(lvlA.pcgMeta?.solvable).toBe(true);
  });

  it('generates verified solvable levels across all 6 mission types and multiple sizes', () => {
    const missions: MissionType[] = [
      'reach_goal',
      'collect_and_exit',
      'key_door_unlock',
      'switch_laser_sync',
      'energy_budget_route',
      'ordered_beacons',
    ];
    for (const missionType of missions) {
      const lvl = generatePCGLevel({
        seed: `verify-${missionType}`,
        width: 11,
        height: 11,
        difficulty: 'normal',
        missionType,
      });
      expect(lvl.pcgMeta?.solvable).toBe(true);
      const check = verifyLevelCompletable(lvl);
      expect(check.solvable, `PCG mission ${missionType} must be solvable`).toBe(
        true
      );
    }
  });
});

describe('Sandboxed Execution Resource Quotas', () => {
  const sampleLevel = CAMPAIGN_LEVELS[0];

  it('terminates infinite loops safely via maxOps quota', () => {
    const infLoop: ProgramAST = {
      functions: {},
      main: [
        {
          kind: 'while',
          until: false,
          condition: { kind: 'literal', value: true, blockId: 'inf_cond' },
          body: [
            {
              kind: 'change_var',
              varName: 'x',
              delta: { kind: 'literal', value: 1, blockId: null },
              blockId: 'inf_body',
            },
          ],
          blockId: 'inf_while',
        },
      ],
    };
    const res = executeProgram(infLoop, sampleLevel, { maxOps: 500 });
    expect(res.passed).toBe(false);
    expect(res.outcome).toBe('resource_limit');
    expect(res.limitHit).toBe('ops');
  });

  it('terminates unbounded recursion safely via maxCallDepth quota', () => {
    const infRec: ProgramAST = {
      functions: {
        boom: {
          name: 'boom',
          params: [],
          blockId: 'fn_boom',
          body: [{ kind: 'call_stmt', fnName: 'boom', args: [], blockId: 'call_boom' }],
        },
      },
      main: [{ kind: 'call_stmt', fnName: 'boom', args: [], blockId: 'root_call' }],
    };
    const res = executeProgram(infRec, sampleLevel, { maxCallDepth: 16 });
    expect(res.passed).toBe(false);
    expect(res.outcome).toBe('resource_limit');
    expect(res.limitHit).toBe('call_depth');
  });

  it('terminates unbounded memory allocation safely via maxMemoryUnits quota', () => {
    const memBomb: ProgramAST = {
      functions: {},
      main: [
        { kind: 'ds_init', varName: 'big', dsKind: 'list', blockId: null },
        {
          kind: 'while',
          until: false,
          condition: { kind: 'literal', value: true, blockId: null },
          body: [
            {
              kind: 'ds_mutate',
              op: 'push',
              varName: 'big',
              value: { kind: 'literal', value: 42, blockId: null },
              blockId: 'push_bomb',
            },
          ],
          blockId: null,
        },
      ],
    };
    const res = executeProgram(memBomb, sampleLevel, {
      maxOps: 50000,
      maxMemoryUnits: 120,
    });
    expect(res.passed).toBe(false);
    expect(res.outcome).toBe('resource_limit');
    expect(res.limitHit).toBe('memory');
  });
});

describe('Empirical Analysis Growth & Inconclusive Safeguards', () => {
  it('measures O(N) operation & space growth for general BFS across 5 grid scales', async () => {
    // General BFS accepting any walkable tile (not restricted to cost==1)
    const generalBfs: ProgramAST = structuredClone(BFS_SHORTEST_PATH_AST);
    // Replace cost==1 check with radar walkable check so mud doesn't block reachability
    const whileStmt = generalBfs.main[7];
    if (whileStmt.kind === 'while') {
      const forDir = whileStmt.body[2];
      if (forDir.kind === 'for_each_dir') {
        const ifValid = forDir.body[1];
        if (ifValid.kind === 'if') {
          ifValid.branches[0].condition = {
            kind: 'binary',
            op: 'and',
            left: {
              kind: 'radar',
              mode: 'walkable',
              coord: { kind: 'var', name: 'nxt', blockId: null },
              blockId: null,
            },
            right: {
              kind: 'unary',
              op: 'not',
              operand: {
                kind: 'ds_query',
                op: 'has',
                varName: 'visited',
                keyOrIndex: { kind: 'var', name: 'nxt', blockId: null },
                blockId: null,
              },
              blockId: null,
            },
            blockId: null,
          };
        }
      }
    }

    const report = await runEmpiricalAnalysis(generalBfs, {
      baseSeed: 'emp-bfs-suite',
      gridSizes: [7, 9, 11, 13, 15],
      mapsPerScale: 4,
      difficulty: 'normal',
      missionType: 'reach_goal',
    });

    expect(report.overallPassRate).toBe(100);
    expect(report.typicalOpsTrend.status).toBe('determined');
    expect(report.typicalSpaceTrend.status).toBe('determined');
    expect(
      report.scales[4].typicalOps
    ).toBeGreaterThan(report.scales[0].typicalOps * 2.5);
    expect(
      report.scales[4].worstOps
    ).toBeGreaterThanOrEqual(report.scales[4].typicalOps);
  });

  it('marks growth as inconclusive (無法判定) when evidence is insufficient', () => {
    const tooFewScales = estimateGrowthTrend({
      metricName: '操作量',
      mode: 'typical',
      ns: [20, 45],
      ys: [100, 220],
      mapsPerScale: 5,
      scalePassRates: [1, 1],
      scaleLimitHits: [0, 0],
    });
    expect(tooFewScales.status).toBe('inconclusive');
    expect(tooFewScales.complexityLabel).toContain('無法判定');

    const lowPassRate = estimateGrowthTrend({
      metricName: '操作量',
      mode: 'typical',
      ns: [20, 40, 70, 110],
      ys: [15, 15, 16, 15],
      mapsPerScale: 4,
      scalePassRates: [0.25, 0, 0, 0],
      scaleLimitHits: [0, 0, 0, 0],
    });
    expect(lowPassRate.status).toBe('inconclusive');
    expect(lowPassRate.complexityLabel).toContain('無法判定');
  });
});
