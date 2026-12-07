export type Direction = 'N' | 'E' | 'S' | 'W';
export type RelDirection = 'front' | 'left' | 'right' | 'back';
export type KeyColor = 'amber' | 'cyan';
export type PortalChannel = 'A' | 'B';
export type TileTerrain = 'floor' | 'wall' | 'mud';

export type MissionType =
  | 'reach_goal'
  | 'collect_and_exit'
  | 'key_door_unlock'
  | 'switch_laser_sync'
  | 'energy_budget_route'
  | 'ordered_beacons';

export type DifficultyTier = 'easy' | 'normal' | 'hard' | 'extreme';

export interface CellConfig {
  terrain: TileTerrain;
  keyColor?: KeyColor;
  doorColor?: KeyColor;
  doorUnlocked?: boolean;
  crystal?: boolean;
  switchId?: number;
  laserChannel?: number;
  laserOpen?: boolean;
  portalChannel?: PortalChannel;
  beaconOrder?: number;
  energyPod?: number;
}

export interface MissionObjectives {
  reachGoal: boolean;
  requiredCrystals: number;
  requiredBeaconCount: number;
  maxEnergy: number;
  maxSteps: number;
}

export interface PCGVerificationMeta {
  seed: string;
  recipeCode: string;
  algorithm: string;
  difficulty: DifficultyTier;
  walkableCells: number;
  cycleCount: number;
  branchingFactor: number;
  backtrackRepairs: number;
  solvable: boolean;
  optimalSteps: number;
  optimalEnergy: number;
  stateSpaceExplored: number;
  wallFollowerSolvable: boolean;
  witnessRoute: Array<{ x: number; y: number }>;
}

export interface TutorialGuide {
  concept: string;
  summary: string;
  steps: string[];
  hint: string;
  strategyNote: string;
}

export interface LevelDefinition {
  id: string;
  numberLabel: string;
  title: string;
  subtitle: string;
  category: 'tutorial' | 'challenge' | 'pcg';
  conceptTags: string[];
  missionType: MissionType;
  width: number;
  height: number;
  start: { x: number; y: number; dir: Direction };
  goal: { x: number; y: number };
  cells: CellConfig[][];
  objectives: MissionObjectives;
  tutorialGuide?: TutorialGuide;
  starterTemplateId?: string;
  referenceTemplateId?: string;
  pcgMeta?: PCGVerificationMeta;
}

export interface RobotState {
  x: number;
  y: number;
  dir: Direction;
  energy: number;
  stepsTaken: number;
  keys: KeyColor[];
  crystalsCollected: number;
  nextBeaconToActivate: number;
  activatedBeacons: number[];
}

export interface WorldSnapshot {
  width: number;
  height: number;
  goal: { x: number; y: number };
  cells: CellConfig[][];
  robot: RobotState;
  switchStates: Record<number, boolean>;
  visitedCoords: string[];
  inspectedCoords: string[];
  frontierCoords: string[];
  markedPathCoords: string[];
  status: 'running' | 'won' | 'failed';
  failureReason?: string;
}

export type RuntimeValue =
  | number
  | string
  | boolean
  | null
  | RuntimeCollection;

export interface RuntimeCollection {
  kind: 'list' | 'queue' | 'stack' | 'set' | 'map';
  items?: Array<number | string | boolean | null>;
  entries?: Record<string, number | string | boolean | null>;
}

export interface ScopeSnapshot {
  frameName: string;
  variables: Record<string, string>;
}

export interface CollectionSnapshot {
  name: string;
  kind: RuntimeCollection['kind'];
  size: number;
  preview: string[];
}

export interface TraceFrame {
  frameIndex: number;
  blockId: string | null;
  actionLabel: string;
  opCount: number;
  spaceUsed: number;
  peakSpaceUsed: number;
  callDepth: number;
  scopes: ScopeSnapshot[];
  collections: CollectionSnapshot[];
  world: WorldSnapshot;
  logMessage?: string;
}

export interface ResourceLimits {
  maxOps: number;
  maxWorldSteps: number;
  maxCallDepth: number;
  maxMemoryUnits: number;
  maxTimeMs: number;
  recordFullTrace: boolean;
  maxTraceFrames: number;
}

export type ExecutionOutcome =
  | 'won'
  | 'failed_world'
  | 'incomplete_objectives'
  | 'resource_limit'
  | 'runtime_error';

export interface ExecutionResult {
  outcome: ExecutionOutcome;
  passed: boolean;
  message: string;
  errorDetail?: string;
  errorBlockId?: string | null;
  totalOps: number;
  worldSteps: number;
  energyUsed: number;
  remainingEnergy: number;
  peakSpaceUsed: number;
  finalSpaceUsed: number;
  maxCallDepthReached: number;
  elapsedMs: number;
  limitHit?: 'ops' | 'world_steps' | 'call_depth' | 'memory' | 'timeout';
  frames: TraceFrame[];
  finalWorld: WorldSnapshot;
}
