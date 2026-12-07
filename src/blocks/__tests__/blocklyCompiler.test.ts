import * as Blockly from 'blockly';
import { beforeAll, describe, expect, it } from 'vitest';
import { CAMPAIGN_LEVELS } from '../../core/levels/campaignLevels';
import { executeProgram } from '../../core/vm/interpreter';
import { compileWorkspaceToAST, countWorkspaceBlocks } from '../astCompiler';
import { initBlockLabBlocks } from '../blockDefinitions';
import { WORKSPACE_TEMPLATES } from '../starterTemplates';

describe('Blockly Workspace Serialization & AST Compiler End-to-End', () => {
  beforeAll(() => {
    initBlockLabBlocks();
  });

  for (const level of CAMPAIGN_LEVELS) {
    it(`compiles and passes ${level.id} (${level.title}) using its Blockly reference template`, () => {
      const refId = level.referenceTemplateId!;
      const serialized = WORKSPACE_TEMPLATES[refId];
      expect(serialized, `Missing template ${refId}`).toBeDefined();

      const ws = new Blockly.Workspace();
      Blockly.serialization.workspaces.load(serialized, ws);
      expect(countWorkspaceBlocks(ws)).toBeGreaterThan(2);

      const ast = compileWorkspaceToAST(ws);
      const res = executeProgram(ast, level);
      expect(
        res.passed,
        `Level ${level.id} failed with template ${refId}: ${res.message}`
      ).toBe(true);
    });
  }
});
