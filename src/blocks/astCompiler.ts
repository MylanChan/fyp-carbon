import type * as Blockly from 'blockly';
import type { Direction, RelDirection } from '../core/types';
import type {
  BinaryOp,
  DsKind,
  ExprNode,
  FunctionDefNode,
  ProgramAST,
  StmtNode,
} from '../core/vm/astTypes';

function getVarName(block: Blockly.Block, fieldName = 'VAR'): string {
  const id = block.getFieldValue(fieldName);
  if (id) {
    const model = block.workspace.getVariableMap().getVariableById(id);
    if (model) return model.getName();
  }
  const field = block.getField(fieldName);
  return field?.getText() || 'x';
}

function litNum(n: number, blockId: string | null = null): ExprNode {
  return { kind: 'literal', value: n, blockId };
}

function litBool(b: boolean, blockId: string | null = null): ExprNode {
  return { kind: 'literal', value: b, blockId };
}

function litStr(s: string, blockId: string | null = null): ExprNode {
  return { kind: 'literal', value: s, blockId };
}

export function compileExprInput(
  parentBlock: Blockly.Block,
  inputName: string,
  fallback: ExprNode = litNum(0, parentBlock.id)
): ExprNode {
  const target = parentBlock.getInputTargetBlock(inputName);
  if (!target || !target.isEnabled()) return fallback;
  return compileExprBlock(target);
}

export function compileExprBlock(block: Blockly.Block): ExprNode {
  const id = block.id;

  switch (block.type) {
    case 'math_number':
      return litNum(Number(block.getFieldValue('NUM') ?? 0), id);

    case 'text':
      return litStr(String(block.getFieldValue('TEXT') ?? ''), id);

    case 'logic_boolean':
      return litBool(block.getFieldValue('BOOL') === 'TRUE', id);

    case 'variables_get':
      return {
        kind: 'var',
        name: getVarName(block, 'VAR'),
        blockId: id,
      };

    case 'logic_negate':
      return {
        kind: 'unary',
        op: 'not',
        operand: compileExprInput(block, 'BOOL', litBool(false, id)),
        blockId: id,
      };

    case 'logic_compare': {
      const opMap: Record<string, BinaryOp> = {
        EQ: '==',
        NEQ: '!=',
        LT: '<',
        LTE: '<=',
        GT: '>',
        GTE: '>=',
      };
      const rawOp = String(block.getFieldValue('OP') || 'EQ');
      return {
        kind: 'binary',
        op: opMap[rawOp] ?? '==',
        left: compileExprInput(block, 'A', litNum(0, id)),
        right: compileExprInput(block, 'B', litNum(0, id)),
        blockId: id,
      };
    }

    case 'logic_operation': {
      const rawOp = String(block.getFieldValue('OP') || 'AND');
      return {
        kind: 'binary',
        op: rawOp === 'OR' ? 'or' : 'and',
        left: compileExprInput(block, 'A', litBool(false, id)),
        right: compileExprInput(block, 'B', litBool(false, id)),
        blockId: id,
      };
    }

    case 'math_arithmetic': {
      const opMap: Record<string, BinaryOp> = {
        ADD: '+',
        MINUS: '-',
        MULTIPLY: '*',
        DIVIDE: '/',
      };
      const rawOp = String(block.getFieldValue('OP') || 'ADD');
      if (rawOp === 'POWER') {
        // Approximate integer power via multiplication or fallback
        return {
          kind: 'binary',
          op: '*',
          left: compileExprInput(block, 'A', litNum(1, id)),
          right: compileExprInput(block, 'B', litNum(1, id)),
          blockId: id,
        };
      }
      return {
        kind: 'binary',
        op: opMap[rawOp] ?? '+',
        left: compileExprInput(block, 'A', litNum(0, id)),
        right: compileExprInput(block, 'B', litNum(0, id)),
        blockId: id,
      };
    }

    case 'bl_can_move':
      return {
        kind: 'sensor_rel',
        relDir: (block.getFieldValue('REL_DIR') || 'front') as RelDirection,
        blockId: id,
      };

    case 'bl_sensor_bool':
    case 'bl_sensor_num':
    case 'bl_sensor_coord':
      return {
        kind: 'sensor_state',
        sensor: block.getFieldValue('SENSOR'),
        blockId: id,
      };

    case 'bl_coord_make':
      return {
        kind: 'coord_op',
        op: 'make',
        a: compileExprInput(block, 'X', litNum(1, id)),
        b: compileExprInput(block, 'Y', litNum(1, id)),
        blockId: id,
      };

    case 'bl_coord_neighbor':
      return {
        kind: 'coord_op',
        op: 'neighbor',
        a: compileExprInput(block, 'COORD', litStr('1,1', id)),
        b: compileExprInput(block, 'DIR', litStr('E', id)),
        blockId: id,
      };

    case 'bl_radar_walkable':
      return {
        kind: 'radar',
        mode: 'walkable',
        coord: compileExprInput(block, 'COORD', litStr('1,1', id)),
        blockId: id,
      };

    case 'bl_radar_cost':
      return {
        kind: 'radar',
        mode: 'cost',
        coord: compileExprInput(block, 'COORD', litStr('1,1', id)),
        blockId: id,
      };

    case 'bl_radar_feature':
      return {
        kind: 'radar',
        mode: 'feature',
        coord: compileExprInput(block, 'COORD', litStr('1,1', id)),
        blockId: id,
      };

    case 'bl_ds_pop':
      return {
        kind: 'ds_query',
        op: 'pop',
        varName: getVarName(block, 'VAR'),
        blockId: id,
      };

    case 'bl_ds_peek':
      return {
        kind: 'ds_query',
        op: 'peek',
        varName: getVarName(block, 'VAR'),
        blockId: id,
      };

    case 'bl_ds_get':
      return {
        kind: 'ds_query',
        op: 'get',
        varName: getVarName(block, 'VAR'),
        keyOrIndex: compileExprInput(block, 'KEY', litNum(0, id)),
        blockId: id,
      };

    case 'bl_ds_has':
      return {
        kind: 'ds_query',
        op: 'has',
        varName: getVarName(block, 'VAR'),
        keyOrIndex: compileExprInput(block, 'KEY', litStr('1,1', id)),
        blockId: id,
      };

    case 'bl_ds_empty':
      return {
        kind: 'ds_query',
        op: 'is_empty',
        varName: getVarName(block, 'VAR'),
        blockId: id,
      };

    case 'bl_ds_size':
      return {
        kind: 'ds_query',
        op: 'size',
        varName: getVarName(block, 'VAR'),
        blockId: id,
      };

    case 'procedures_callreturn': {
      const fnName = String(block.getFieldValue('NAME') || 'fn');
      const args: ExprNode[] = [];
      for (let i = 0; block.getInput(`ARG${i}`); i++) {
        args.push(compileExprInput(block, `ARG${i}`, litNum(0, id)));
      }
      return {
        kind: 'call_expr',
        fnName,
        args,
        blockId: id,
      };
    }

    default:
      return litNum(0, id);
  }
}

export function compileStmtChain(firstBlock: Blockly.Block | null): StmtNode[] {
  const stmts: StmtNode[] = [];
  let cur: Blockly.Block | null = firstBlock;

  while (cur) {
    if (cur.isEnabled()) {
      const compiled = compileSingleStmt(cur);
      if (compiled) {
        stmts.push(compiled);
      }
    }
    cur = cur.getNextBlock();
  }

  return stmts;
}

function compileSingleStmt(block: Blockly.Block): StmtNode | null {
  const id = block.id;

  switch (block.type) {
    case 'bl_start':
      return null;

    case 'bl_move_forward':
      return { kind: 'action', action: 'move_forward', blockId: id };

    case 'bl_turn':
      return {
        kind: 'action',
        action:
          block.getFieldValue('DIR') === 'LEFT' ? 'turn_left' : 'turn_right',
        blockId: id,
      };

    case 'bl_move_cardinal':
      return {
        kind: 'move_cardinal',
        dir: (block.getFieldValue('DIR') || 'E') as Direction,
        blockId: id,
      };

    case 'bl_move_to_coord':
      return {
        kind: 'move_to_coord',
        coord: compileExprInput(block, 'COORD', litStr('1,1', id)),
        blockId: id,
      };

    case 'bl_pick_up':
      return { kind: 'action', action: 'pick_up', blockId: id };

    case 'bl_unlock_door':
      return { kind: 'action', action: 'unlock_door', blockId: id };

    case 'bl_toggle_switch':
      return { kind: 'action', action: 'toggle_switch', blockId: id };

    case 'bl_use_portal':
      return { kind: 'action', action: 'use_portal', blockId: id };

    case 'bl_activate_beacon':
      return { kind: 'action', action: 'activate_beacon', blockId: id };

    case 'bl_mark_path':
      return {
        kind: 'mark_path',
        coord: compileExprInput(block, 'COORD', litStr('1,1', id)),
        blockId: id,
      };

    case 'bl_log':
      return {
        kind: 'log',
        message: compileExprInput(block, 'MSG', litStr('', id)),
        blockId: id,
      };

    case 'variables_set':
      return {
        kind: 'set_var',
        varName: getVarName(block, 'VAR'),
        value: compileExprInput(block, 'VALUE', litNum(0, id)),
        blockId: id,
      };

    case 'math_change':
      return {
        kind: 'change_var',
        varName: getVarName(block, 'VAR'),
        delta: compileExprInput(block, 'DELTA', litNum(1, id)),
        blockId: id,
      };

    case 'bl_ds_init':
      return {
        kind: 'ds_init',
        varName: getVarName(block, 'VAR'),
        dsKind: (block.getFieldValue('KIND') || 'queue') as DsKind,
        blockId: id,
      };

    case 'bl_ds_push':
      return {
        kind: 'ds_mutate',
        op: 'push',
        varName: getVarName(block, 'VAR'),
        value: compileExprInput(block, 'VAL', litNum(0, id)),
        blockId: id,
      };

    case 'bl_ds_set_at':
      return {
        kind: 'ds_mutate',
        op: 'set_at',
        varName: getVarName(block, 'VAR'),
        keyOrIndex: compileExprInput(block, 'KEY', litStr('1,1', id)),
        value: compileExprInput(block, 'VAL', litStr('1,1', id)),
        blockId: id,
      };

    case 'controls_if': {
      const branches: Array<{
        condition: ExprNode;
        body: StmtNode[];
        blockId: string | null;
      }> = [];
      for (let i = 0; block.getInput(`IF${i}`); i++) {
        branches.push({
          condition: compileExprInput(block, `IF${i}`, litBool(false, id)),
          body: compileStmtChain(block.getInputTargetBlock(`DO${i}`)),
          blockId: id,
        });
      }
      const elseTarget = block.getInputTargetBlock('ELSE');
      return {
        kind: 'if',
        branches,
        elseBody: elseTarget ? compileStmtChain(elseTarget) : undefined,
        blockId: id,
      };
    }

    case 'controls_repeat_ext':
      return {
        kind: 'repeat_times',
        count: compileExprInput(block, 'TIMES', litNum(1, id)),
        body: compileStmtChain(block.getInputTargetBlock('DO')),
        blockId: id,
      };

    case 'controls_whileUntil':
      return {
        kind: 'while',
        until: block.getFieldValue('MODE') === 'UNTIL',
        condition: compileExprInput(block, 'BOOL', litBool(false, id)),
        body: compileStmtChain(block.getInputTargetBlock('DO')),
        blockId: id,
      };

    case 'controls_for':
      return {
        kind: 'for_range',
        varName: getVarName(block, 'VAR'),
        from: compileExprInput(block, 'FROM', litNum(1, id)),
        to: compileExprInput(block, 'TO', litNum(5, id)),
        step: compileExprInput(block, 'BY', litNum(1, id)),
        body: compileStmtChain(block.getInputTargetBlock('DO')),
        blockId: id,
      };

    case 'bl_for_each_dir':
      return {
        kind: 'for_each_dir',
        varName: getVarName(block, 'VAR'),
        body: compileStmtChain(block.getInputTargetBlock('DO')),
        blockId: id,
      };

    case 'controls_flow_statements':
      return block.getFieldValue('FLOW') === 'CONTINUE'
        ? { kind: 'continue', blockId: id }
        : { kind: 'break', blockId: id };

    case 'procedures_callnoreturn': {
      const fnName = String(block.getFieldValue('NAME') || 'fn');
      const args: ExprNode[] = [];
      for (let i = 0; block.getInput(`ARG${i}`); i++) {
        args.push(compileExprInput(block, `ARG${i}`, litNum(0, id)));
      }
      return {
        kind: 'call_stmt',
        fnName,
        args,
        blockId: id,
      };
    }

    case 'procedures_ifreturn': {
      const cond = compileExprInput(block, 'CONDITION', litBool(false, id));
      const hasVal = Boolean(block.getInput('VALUE'));
      return {
        kind: 'if',
        branches: [
          {
            condition: cond,
            body: [
              {
                kind: 'return',
                value: hasVal
                  ? compileExprInput(block, 'VALUE', litNum(0, id))
                  : undefined,
                blockId: id,
              },
            ],
            blockId: id,
          },
        ],
        blockId: id,
      };
    }

    default:
      return null;
  }
}

export function compileWorkspaceToAST(workspace: Blockly.Workspace): ProgramAST {
  const functions: Record<string, FunctionDefNode> = {};
  const topBlocks = workspace.getTopBlocks(true);

  for (const top of topBlocks) {
    if (!top.isEnabled()) continue;
    if (
      top.type === 'procedures_defnoreturn' ||
      top.type === 'procedures_defreturn'
    ) {
      const name = String(top.getFieldValue('NAME') || 'fn');
      const models = top.getVarModels?.() ?? [];
      const params =
        models.length > 0
          ? models.map((m) => m.getName())
          : (top.getVars?.() ?? []);
      const body = compileStmtChain(top.getInputTargetBlock('STACK'));
      if (top.type === 'procedures_defreturn' && top.getInput('RETURN')) {
        body.push({
          kind: 'return',
          value: compileExprInput(top, 'RETURN', litNum(0, top.id)),
          blockId: top.id,
        });
      }
      functions[name] = {
        name,
        params,
        body,
        blockId: top.id,
      };
    }
  }

  // Prefer bl_start hat block if present; otherwise compile top-level non-procedure statement chains
  const startBlocks = topBlocks.filter(
    (b) => b.isEnabled() && b.type === 'bl_start'
  );

  const main: StmtNode[] = [];
  if (startBlocks.length > 0) {
    for (const sb of startBlocks) {
      main.push(...compileStmtChain(sb.getNextBlock()));
    }
  } else {
    for (const top of topBlocks) {
      if (!top.isEnabled()) continue;
      if (
        top.type === 'procedures_defnoreturn' ||
        top.type === 'procedures_defreturn'
      ) {
        continue;
      }
      if (top.previousConnection || top.nextConnection) {
        main.push(...compileStmtChain(top));
      }
    }
  }

  return { functions, main };
}

export function countWorkspaceBlocks(workspace: Blockly.Workspace): number {
  return workspace
    .getAllBlocks(false)
    .filter((b) => !b.isShadow() && b.isEnabled()).length;
}
