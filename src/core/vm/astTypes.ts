import type { Direction, RelDirection } from '../types';

export type BinaryOp =
  | '+'
  | '-'
  | '*'
  | '/'
  | '%'
  | '=='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | 'and'
  | 'or';

export type UnaryOp = 'not' | 'neg';

export type DsKind = 'list' | 'queue' | 'stack' | 'set' | 'map';

export type ExprNode =
  | {
      kind: 'literal';
      value: number | string | boolean;
      blockId: string | null;
    }
  | {
      kind: 'var';
      name: string;
      blockId: string | null;
    }
  | {
      kind: 'binary';
      op: BinaryOp;
      left: ExprNode;
      right: ExprNode;
      blockId: string | null;
    }
  | {
      kind: 'unary';
      op: UnaryOp;
      operand: ExprNode;
      blockId: string | null;
    }
  | {
      kind: 'sensor_rel';
      relDir: RelDirection;
      blockId: string | null;
    }
  | {
      kind: 'sensor_state';
      sensor:
        | 'at_goal'
        | 'has_item_here'
        | 'has_locked_door_ahead'
        | 'has_laser_ahead'
        | 'has_switch_here'
        | 'has_portal_here'
        | 'beacon_here'
        | 'robot_x'
        | 'robot_y'
        | 'robot_coord'
        | 'robot_dir'
        | 'goal_x'
        | 'goal_y'
        | 'goal_coord'
        | 'remaining_energy'
        | 'crystals_collected'
        | 'crystals_required'
        | 'next_beacon'
        | 'map_width'
        | 'map_height';
      blockId: string | null;
    }
  | {
      kind: 'coord_op';
      op: 'make' | 'x' | 'y' | 'neighbor';
      a: ExprNode;
      b?: ExprNode;
      blockId: string | null;
    }
  | {
      kind: 'radar';
      mode: 'walkable' | 'cost' | 'feature';
      coord: ExprNode;
      blockId: string | null;
    }
  | {
      kind: 'ds_query';
      op: 'pop' | 'peek' | 'get' | 'has' | 'size' | 'is_empty';
      varName: string;
      keyOrIndex?: ExprNode;
      blockId: string | null;
    }
  | {
      kind: 'call_expr';
      fnName: string;
      args: ExprNode[];
      blockId: string | null;
    };

export type StmtNode =
  | {
      kind: 'action';
      action:
        | 'move_forward'
        | 'turn_left'
        | 'turn_right'
        | 'pick_up'
        | 'unlock_door'
        | 'toggle_switch'
        | 'use_portal'
        | 'activate_beacon';
      blockId: string | null;
    }
  | {
      kind: 'move_cardinal';
      dir: ExprNode | Direction;
      blockId: string | null;
    }
  | {
      kind: 'move_to_coord';
      coord: ExprNode;
      blockId: string | null;
    }
  | {
      kind: 'mark_path';
      coord: ExprNode;
      blockId: string | null;
    }
  | {
      kind: 'log';
      message: ExprNode;
      blockId: string | null;
    }
  | {
      kind: 'if';
      branches: Array<{
        condition: ExprNode;
        body: StmtNode[];
        blockId: string | null;
      }>;
      elseBody?: StmtNode[];
      blockId: string | null;
    }
  | {
      kind: 'repeat_times';
      count: ExprNode;
      body: StmtNode[];
      blockId: string | null;
    }
  | {
      kind: 'while';
      until: boolean;
      condition: ExprNode;
      body: StmtNode[];
      blockId: string | null;
    }
  | {
      kind: 'for_range';
      varName: string;
      from: ExprNode;
      to: ExprNode;
      step: ExprNode;
      body: StmtNode[];
      blockId: string | null;
    }
  | {
      kind: 'for_each_dir';
      varName: string;
      body: StmtNode[];
      blockId: string | null;
    }
  | {
      kind: 'set_var';
      varName: string;
      value: ExprNode;
      blockId: string | null;
    }
  | {
      kind: 'change_var';
      varName: string;
      delta: ExprNode;
      blockId: string | null;
    }
  | {
      kind: 'ds_init';
      varName: string;
      dsKind: DsKind;
      blockId: string | null;
    }
  | {
      kind: 'ds_mutate';
      op: 'push' | 'set_at' | 'delete_key' | 'clear';
      varName: string;
      keyOrIndex?: ExprNode;
      value?: ExprNode;
      blockId: string | null;
    }
  | {
      kind: 'call_stmt';
      fnName: string;
      args: ExprNode[];
      blockId: string | null;
    }
  | {
      kind: 'return';
      value?: ExprNode;
      blockId: string | null;
    }
  | {
      kind: 'break';
      blockId: string | null;
    }
  | {
      kind: 'continue';
      blockId: string | null;
    };

export interface FunctionDefNode {
  name: string;
  params: string[];
  body: StmtNode[];
  blockId: string | null;
}

export interface ProgramAST {
  functions: Record<string, FunctionDefNode>;
  main: StmtNode[];
}
