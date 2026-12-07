import type * as Blockly from 'blockly';

export const BLOCKLAB_TOOLBOX: Blockly.utils.toolbox.ToolboxInfo = {
  kind: 'categoryToolbox',
  contents: [
    {
      kind: 'category',
      name: '角色動作',
      categorystyle: 'action_category',
      contents: [
        { kind: 'block', type: 'bl_start' },
        { kind: 'block', type: 'bl_move_forward' },
        { kind: 'block', type: 'bl_turn' },
        { kind: 'block', type: 'bl_pick_up' },
        { kind: 'block', type: 'bl_unlock_door' },
        { kind: 'block', type: 'bl_toggle_switch' },
        { kind: 'block', type: 'bl_activate_beacon' },
        { kind: 'block', type: 'bl_use_portal' },
        { kind: 'block', type: 'bl_move_cardinal' },
        {
          kind: 'block',
          type: 'bl_move_to_coord',
          inputs: {
            COORD: {
              shadow: {
                type: 'text',
                fields: { TEXT: '2,1' },
              },
            },
          },
        },
        {
          kind: 'block',
          type: 'bl_mark_path',
          inputs: {
            COORD: {
              shadow: {
                type: 'text',
                fields: { TEXT: '2,1' },
              },
            },
          },
        },
        {
          kind: 'block',
          type: 'bl_log',
          inputs: {
            MSG: {
              shadow: {
                type: 'text',
                fields: { TEXT: '抵達檢查點' },
              },
            },
          },
        },
      ],
    },
    {
      kind: 'category',
      name: '感測與雷達',
      categorystyle: 'sensor_category',
      contents: [
        { kind: 'block', type: 'bl_can_move' },
        { kind: 'block', type: 'bl_sensor_bool' },
        { kind: 'block', type: 'bl_sensor_num' },
        { kind: 'block', type: 'bl_sensor_coord' },
        { kind: 'block', type: 'bl_radar_walkable' },
        { kind: 'block', type: 'bl_radar_cost' },
        { kind: 'block', type: 'bl_radar_feature' },
        { kind: 'block', type: 'bl_coord_neighbor' },
        {
          kind: 'block',
          type: 'bl_coord_make',
          inputs: {
            X: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
            Y: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
          },
        },
      ],
    },
    {
      kind: 'category',
      name: '條件邏輯',
      categorystyle: 'logic_category',
      contents: [
        { kind: 'block', type: 'controls_if' },
        { kind: 'block', type: 'logic_compare' },
        { kind: 'block', type: 'logic_operation' },
        { kind: 'block', type: 'logic_negate' },
        { kind: 'block', type: 'logic_boolean' },
      ],
    },
    {
      kind: 'category',
      name: '迴圈控制',
      categorystyle: 'loop_category',
      contents: [
        { kind: 'block', type: 'controls_whileUntil' },
        {
          kind: 'block',
          type: 'controls_repeat_ext',
          inputs: {
            TIMES: {
              shadow: { type: 'math_number', fields: { NUM: 4 } },
            },
          },
        },
        { kind: 'block', type: 'bl_for_each_dir' },
        {
          kind: 'block',
          type: 'controls_for',
          inputs: {
            FROM: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
            TO: { shadow: { type: 'math_number', fields: { NUM: 5 } } },
            BY: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
          },
        },
        { kind: 'block', type: 'controls_flow_statements' },
      ],
    },
    {
      kind: 'category',
      name: '數值與文字',
      categorystyle: 'math_category',
      contents: [
        { kind: 'block', type: 'math_number', fields: { NUM: 1 } },
        { kind: 'block', type: 'math_arithmetic' },
        { kind: 'block', type: 'text', fields: { TEXT: '1,1' } },
      ],
    },
    {
      kind: 'category',
      name: '變數',
      categorystyle: 'variable_category',
      custom: 'VARIABLE',
    },
    {
      kind: 'category',
      name: '資料結構',
      categorystyle: 'ds_category',
      contents: [
        { kind: 'block', type: 'bl_ds_init' },
        { kind: 'block', type: 'bl_ds_push' },
        { kind: 'block', type: 'bl_ds_pop' },
        { kind: 'block', type: 'bl_ds_peek' },
        { kind: 'block', type: 'bl_ds_has' },
        { kind: 'block', type: 'bl_ds_empty' },
        { kind: 'block', type: 'bl_ds_size' },
        { kind: 'block', type: 'bl_ds_set_at' },
        { kind: 'block', type: 'bl_ds_get' },
      ],
    },
    {
      kind: 'category',
      name: '自訂函式',
      categorystyle: 'procedure_category',
      custom: 'PROCEDURE',
    },
  ],
};
