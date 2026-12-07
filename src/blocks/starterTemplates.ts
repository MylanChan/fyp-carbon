import type * as Blockly from 'blockly';

type SerializedBlock = Blockly.serialization.blocks.State;
export type SerializedWorkspace = Record<string, unknown>;

function chain(blocks: SerializedBlock[]): SerializedBlock {
  if (blocks.length === 0) {
    return { type: 'bl_start' };
  }
  const clones = blocks.map((b) => ({ ...b }));
  for (let i = 0; i < clones.length - 1; i++) {
    clones[i].next = { block: clones[i + 1] };
  }
  return clones[0];
}

const vId = (name: string) => `var_${name}`;

const bNum = (n: number): SerializedBlock => ({
  type: 'math_number',
  fields: { NUM: n },
});

const bBool = (b: boolean): SerializedBlock => ({
  type: 'logic_boolean',
  fields: { BOOL: b ? 'TRUE' : 'FALSE' },
});

const bVar = (name: string): SerializedBlock => ({
  type: 'variables_get',
  fields: { VAR: { id: vId(name) } },
});

const bSet = (name: string, val: SerializedBlock): SerializedBlock => ({
  type: 'variables_set',
  fields: { VAR: { id: vId(name) } },
  inputs: { VALUE: { block: val } },
});

const bChange = (name: string, delta: number): SerializedBlock => ({
  type: 'math_change',
  fields: { VAR: { id: vId(name) } },
  inputs: { DELTA: { block: bNum(delta) } },
});

const bNot = (expr: SerializedBlock): SerializedBlock => ({
  type: 'logic_negate',
  inputs: { BOOL: { block: expr } },
});

const bCmp = (
  op: 'EQ' | 'NEQ' | 'LT' | 'LTE' | 'GT' | 'GTE',
  a: SerializedBlock,
  b: SerializedBlock
): SerializedBlock => ({
  type: 'logic_compare',
  fields: { OP: op },
  inputs: {
    A: { block: a },
    B: { block: b },
  },
});

const bAnd = (a: SerializedBlock, b: SerializedBlock): SerializedBlock => ({
  type: 'logic_operation',
  fields: { OP: 'AND' },
  inputs: {
    A: { block: a },
    B: { block: b },
  },
});

const bIf = (
  cond: SerializedBlock,
  doStmts: SerializedBlock[],
  elseStmts?: SerializedBlock[]
): SerializedBlock => {
  const inputs: Record<string, { block: SerializedBlock }> = {
    IF0: { block: cond },
  };
  if (doStmts.length > 0) {
    inputs.DO0 = { block: chain(doStmts) };
  }
  if (elseStmts && elseStmts.length > 0) {
    inputs.ELSE = { block: chain(elseStmts) };
  }
  return {
    type: 'controls_if',
    ...(elseStmts && elseStmts.length > 0
      ? { extraState: { hasElse: true } }
      : {}),
    inputs,
  };
};

const bWhile = (
  mode: 'WHILE' | 'UNTIL',
  cond: SerializedBlock,
  doStmts: SerializedBlock[]
): SerializedBlock => ({
  type: 'controls_whileUntil',
  fields: { MODE: mode },
  inputs: {
    BOOL: { block: cond },
    ...(doStmts.length > 0 ? { DO: { block: chain(doStmts) } } : {}),
  },
});

const bRepeat = (
  times: number,
  doStmts: SerializedBlock[]
): SerializedBlock => ({
  type: 'controls_repeat_ext',
  inputs: {
    TIMES: { block: bNum(times) },
    ...(doStmts.length > 0 ? { DO: { block: chain(doStmts) } } : {}),
  },
});

const bCanMove = (
  rel: 'front' | 'left' | 'right' | 'back'
): SerializedBlock => ({
  type: 'bl_can_move',
  fields: { REL_DIR: rel },
});

const bSensorBool = (sensor: string): SerializedBlock => ({
  type: 'bl_sensor_bool',
  fields: { SENSOR: sensor },
});

const bSensorNum = (sensor: string): SerializedBlock => ({
  type: 'bl_sensor_num',
  fields: { SENSOR: sensor },
});

const bSensorCoord = (sensor: string): SerializedBlock => ({
  type: 'bl_sensor_coord',
  fields: { SENSOR: sensor },
});

function makeWorkspace(
  varNames: string[],
  topBlocks: SerializedBlock[]
): SerializedWorkspace {
  return {
    variables: varNames.map((name) => ({ name, id: vId(name) })),
    blocks: {
      languageVersion: 0,
      blocks: topBlocks.map((b, idx) => ({
        x: 28 + idx * 420,
        y: 28,
        ...b,
      })),
    },
  };
}

// Reusable BFS Workspace Generator (avoidMud = true checks radar_cost == 1; false checks radar_walkable)
export function buildBfsWorkspace(avoidMud: boolean): SerializedWorkspace {
  const vars = [
    'queue',
    'visited',
    'parent',
    'startCoord',
    'goalCoord',
    'cur',
    'd',
    'nxt',
    'pathStack',
    'stepNode',
  ];

  const passableCheck: SerializedBlock = avoidMud
    ? bCmp(
        'EQ',
        {
          type: 'bl_radar_cost',
          inputs: { COORD: { block: bVar('nxt') } },
        },
        bNum(1)
      )
    : {
        type: 'bl_radar_walkable',
        inputs: { COORD: { block: bVar('nxt') } },
      };

  const mainStack = chain([
    { type: 'bl_start' },
    {
      type: 'bl_ds_init',
      fields: { VAR: { id: vId('queue') }, KIND: 'queue' },
    },
    {
      type: 'bl_ds_init',
      fields: { VAR: { id: vId('visited') }, KIND: 'set' },
    },
    {
      type: 'bl_ds_init',
      fields: { VAR: { id: vId('parent') }, KIND: 'map' },
    },
    bSet('startCoord', bSensorCoord('robot_coord')),
    bSet('goalCoord', bSensorCoord('goal_coord')),
    {
      type: 'bl_ds_push',
      fields: { VAR: { id: vId('queue') } },
      inputs: { VAL: { block: bVar('startCoord') } },
    },
    {
      type: 'bl_ds_push',
      fields: { VAR: { id: vId('visited') } },
      inputs: { VAL: { block: bVar('startCoord') } },
    },
    bWhile(
      'UNTIL',
      { type: 'bl_ds_empty', fields: { VAR: { id: vId('queue') } } },
      [
        bSet('cur', {
          type: 'bl_ds_pop',
          fields: { VAR: { id: vId('queue') } },
        }),
        bIf(bCmp('EQ', bVar('cur'), bVar('goalCoord')), [
          { type: 'controls_flow_statements', fields: { FLOW: 'BREAK' } },
        ]),
        {
          type: 'bl_for_each_dir',
          fields: { VAR: { id: vId('d') } },
          inputs: {
            DO: {
              block: chain([
                bSet('nxt', {
                  type: 'bl_coord_neighbor',
                  inputs: {
                    COORD: { block: bVar('cur') },
                    DIR: { block: bVar('d') },
                  },
                }),
                bIf(
                  bAnd(
                    passableCheck,
                    bNot({
                      type: 'bl_ds_has',
                      fields: { VAR: { id: vId('visited') } },
                      inputs: { KEY: { block: bVar('nxt') } },
                    })
                  ),
                  [
                    {
                      type: 'bl_ds_push',
                      fields: { VAR: { id: vId('visited') } },
                      inputs: { VAL: { block: bVar('nxt') } },
                    },
                    {
                      type: 'bl_ds_set_at',
                      fields: { VAR: { id: vId('parent') } },
                      inputs: {
                        KEY: { block: bVar('nxt') },
                        VAL: { block: bVar('cur') },
                      },
                    },
                    {
                      type: 'bl_ds_push',
                      fields: { VAR: { id: vId('queue') } },
                      inputs: { VAL: { block: bVar('nxt') } },
                    },
                  ]
                ),
              ]),
            },
          },
        },
      ]
    ),
    {
      type: 'bl_ds_init',
      fields: { VAR: { id: vId('pathStack') }, KIND: 'stack' },
    },
    bSet('stepNode', bVar('goalCoord')),
    bWhile(
      'WHILE',
      bAnd(
        {
          type: 'bl_ds_has',
          fields: { VAR: { id: vId('parent') } },
          inputs: { KEY: { block: bVar('stepNode') } },
        },
        bCmp('NEQ', bVar('stepNode'), bVar('startCoord'))
      ),
      [
        {
          type: 'bl_ds_push',
          fields: { VAR: { id: vId('pathStack') } },
          inputs: { VAL: { block: bVar('stepNode') } },
        },
        {
          type: 'bl_mark_path',
          inputs: { COORD: { block: bVar('stepNode') } },
        },
        bSet('stepNode', {
          type: 'bl_ds_get',
          fields: { VAR: { id: vId('parent') } },
          inputs: { KEY: { block: bVar('stepNode') } },
        }),
      ]
    ),
    bWhile(
      'UNTIL',
      { type: 'bl_ds_empty', fields: { VAR: { id: vId('pathStack') } } },
      [
        {
          type: 'bl_move_to_coord',
          inputs: {
            COORD: {
              block: {
                type: 'bl_ds_pop',
                fields: { VAR: { id: vId('pathStack') } },
              },
            },
          },
        },
      ]
    ),
  ]);

  return makeWorkspace(vars, [mainStack]);
}

// Reusable Physical DFS Backtracking Workspace
export function buildDfsBacktrackWorkspace(): SerializedWorkspace {
  const vars = ['visited', 'trail', 'here', 'moved', 'd', 'nb'];
  const mainStack = chain([
    { type: 'bl_start' },
    {
      type: 'bl_ds_init',
      fields: { VAR: { id: vId('visited') }, KIND: 'set' },
    },
    {
      type: 'bl_ds_init',
      fields: { VAR: { id: vId('trail') }, KIND: 'stack' },
    },
    {
      type: 'bl_ds_push',
      fields: { VAR: { id: vId('visited') } },
      inputs: { VAL: { block: bSensorCoord('robot_coord') } },
    },
    bWhile('WHILE', bBool(true), [
      bIf(bSensorBool('has_item_here'), [{ type: 'bl_pick_up' }]),
      bSet('here', bSensorCoord('robot_coord')),
      bSet('moved', bBool(false)),
      {
        type: 'bl_for_each_dir',
        fields: { VAR: { id: vId('d') } },
        inputs: {
          DO: {
            block: chain([
              bSet('nb', {
                type: 'bl_coord_neighbor',
                inputs: {
                  COORD: { block: bVar('here') },
                  DIR: { block: bVar('d') },
                },
              }),
              bIf(
                bAnd(
                  {
                    type: 'bl_radar_walkable',
                    inputs: { COORD: { block: bVar('nb') } },
                  },
                  bNot({
                    type: 'bl_ds_has',
                    fields: { VAR: { id: vId('visited') } },
                    inputs: { KEY: { block: bVar('nb') } },
                  })
                ),
                [
                  {
                    type: 'bl_ds_push',
                    fields: { VAR: { id: vId('trail') } },
                    inputs: { VAL: { block: bVar('here') } },
                  },
                  {
                    type: 'bl_ds_push',
                    fields: { VAR: { id: vId('visited') } },
                    inputs: { VAL: { block: bVar('nb') } },
                  },
                  {
                    type: 'bl_move_to_coord',
                    inputs: { COORD: { block: bVar('nb') } },
                  },
                  bSet('moved', bBool(true)),
                  {
                    type: 'controls_flow_statements',
                    fields: { FLOW: 'BREAK' },
                  },
                ]
              ),
            ]),
          },
        },
      },
      bIf(bNot(bVar('moved')), [
        bIf(
          { type: 'bl_ds_empty', fields: { VAR: { id: vId('trail') } } },
          [{ type: 'controls_flow_statements', fields: { FLOW: 'BREAK' } }]
        ),
        {
          type: 'bl_move_to_coord',
          inputs: {
            COORD: {
              block: {
                type: 'bl_ds_pop',
                fields: { VAR: { id: vId('trail') } },
              },
            },
          },
        },
      ]),
    ]),
  ]);

  return makeWorkspace(vars, [mainStack]);
}

// Right-Hand Wall Follower (O(1) constant memory!)
export function buildWallFollowerWorkspace(): SerializedWorkspace {
  const mainStack = chain([
    { type: 'bl_start' },
    bWhile('UNTIL', bSensorBool('at_goal'), [
      bIf(bSensorBool('has_item_here'), [{ type: 'bl_pick_up' }]),
      bIf(
        bCanMove('right'),
        [
          { type: 'bl_turn', fields: { DIR: 'RIGHT' } },
          { type: 'bl_move_forward' },
        ],
        [
          bIf(
            bCanMove('front'),
            [{ type: 'bl_move_forward' }],
            [{ type: 'bl_turn', fields: { DIR: 'LEFT' } }]
          ),
        ]
      ),
    ]),
  ]);
  return makeWorkspace([], [mainStack]);
}

// Naive Re-scanning BFS (Re-runs full BFS from scratch before EVERY SINGLE STEP -> O(N^2) operations!)
export function buildNaiveRescanWorkspace(): SerializedWorkspace {
  const vars = [
    'queue',
    'visited',
    'parent',
    'startCoord',
    'goalCoord',
    'cur',
    'd',
    'nxt',
    'stepNode',
    'prevNode',
  ];

  const mainStack = chain([
    { type: 'bl_start' },
    bWhile('UNTIL', bSensorBool('at_goal'), [
      {
        type: 'bl_ds_init',
        fields: { VAR: { id: vId('queue') }, KIND: 'queue' },
      },
      {
        type: 'bl_ds_init',
        fields: { VAR: { id: vId('visited') }, KIND: 'set' },
      },
      {
        type: 'bl_ds_init',
        fields: { VAR: { id: vId('parent') }, KIND: 'map' },
      },
      bSet('startCoord', bSensorCoord('robot_coord')),
      bSet('goalCoord', bSensorCoord('goal_coord')),
      {
        type: 'bl_ds_push',
        fields: { VAR: { id: vId('queue') } },
        inputs: { VAL: { block: bVar('startCoord') } },
      },
      {
        type: 'bl_ds_push',
        fields: { VAR: { id: vId('visited') } },
        inputs: { VAL: { block: bVar('startCoord') } },
      },
      bWhile(
        'UNTIL',
        { type: 'bl_ds_empty', fields: { VAR: { id: vId('queue') } } },
        [
          bSet('cur', {
            type: 'bl_ds_pop',
            fields: { VAR: { id: vId('queue') } },
          }),
          {
            type: 'bl_for_each_dir',
            fields: { VAR: { id: vId('d') } },
            inputs: {
              DO: {
                block: chain([
                  bSet('nxt', {
                    type: 'bl_coord_neighbor',
                    inputs: {
                      COORD: { block: bVar('cur') },
                      DIR: { block: bVar('d') },
                    },
                  }),
                  bIf(
                    bAnd(
                      {
                        type: 'bl_radar_walkable',
                        inputs: { COORD: { block: bVar('nxt') } },
                      },
                      bNot({
                        type: 'bl_ds_has',
                        fields: { VAR: { id: vId('visited') } },
                        inputs: { KEY: { block: bVar('nxt') } },
                      })
                    ),
                    [
                      {
                        type: 'bl_ds_push',
                        fields: { VAR: { id: vId('visited') } },
                        inputs: { VAL: { block: bVar('nxt') } },
                      },
                      {
                        type: 'bl_ds_set_at',
                        fields: { VAR: { id: vId('parent') } },
                        inputs: {
                          KEY: { block: bVar('nxt') },
                          VAL: { block: bVar('cur') },
                        },
                      },
                      {
                        type: 'bl_ds_push',
                        fields: { VAR: { id: vId('queue') } },
                        inputs: { VAL: { block: bVar('nxt') } },
                      },
                    ]
                  ),
                ]),
              },
            },
          },
        ]
      ),
      bSet('stepNode', bVar('goalCoord')),
      bWhile(
        'WHILE',
        bCmp('NEQ', bVar('stepNode'), bVar('startCoord')),
        [
          bSet('prevNode', {
            type: 'bl_ds_get',
            fields: { VAR: { id: vId('parent') } },
            inputs: { KEY: { block: bVar('stepNode') } },
          }),
          bIf(bCmp('EQ', bVar('prevNode'), bVar('startCoord')), [
            {
              type: 'controls_flow_statements',
              fields: { FLOW: 'BREAK' },
            },
          ]),
          bSet('stepNode', bVar('prevNode')),
        ]
      ),
      {
        type: 'bl_move_to_coord',
        inputs: { COORD: { block: bVar('stepNode') } },
      },
    ]),
  ]);

  return makeWorkspace(vars, [mainStack]);
}

export const WORKSPACE_TEMPLATES: Record<string, SerializedWorkspace> = {
  // Starter Scaffolds (light guided hint blocks for beginners to complete)
  'starter-tut-01': makeWorkspace([], [
    chain([
      { type: 'bl_start' },
      bWhile('UNTIL', bSensorBool('at_goal'), [
        bIf(bSensorBool('has_switch_here'), [{ type: 'bl_toggle_switch' }]),
      ]),
    ]),
  ]),

  'starter-tut-02': makeWorkspace([], [
    chain([
      { type: 'bl_start' },
      bWhile('UNTIL', bSensorBool('at_goal'), [
        bIf(bSensorBool('has_item_here'), [{ type: 'bl_pick_up' }]),
      ]),
    ]),
  ]),

  'starter-tut-03': makeWorkspace(['target'], [
    chain([
      { type: 'bl_start' },
      bSet('target', bNum(1)),
      bWhile('UNTIL', bSensorBool('at_goal'), []),
    ]),
  ]),

  'starter-tut-04': makeWorkspace([], [
    {
      type: 'procedures_defnoreturn',
      fields: { NAME: '探索北側支線' },
      inputs: {
        STACK: {
          block: chain([
            { type: 'bl_turn', fields: { DIR: 'LEFT' } },
            { type: 'bl_move_forward' },
          ]),
        },
      },
    },
    chain([
      { type: 'bl_start' },
      bRepeat(2, [{ type: 'bl_move_forward' }]),
      {
        type: 'procedures_callnoreturn',
        extraState: { name: '探索北側支線' },
      },
    ]),
  ]),

  'starter-tut-05': makeWorkspace(['backtrack'], [
    chain([
      { type: 'bl_start' },
      {
        type: 'bl_ds_init',
        fields: { VAR: { id: vId('backtrack') }, KIND: 'stack' },
      },
      { type: 'bl_move_forward' },
    ]),
  ]),

  'starter-tut-06-bfs': makeWorkspace(['queue', 'visited', 'parent'], [
    chain([
      { type: 'bl_start' },
      {
        type: 'bl_ds_init',
        fields: { VAR: { id: vId('queue') }, KIND: 'queue' },
      },
      {
        type: 'bl_ds_init',
        fields: { VAR: { id: vId('visited') }, KIND: 'set' },
      },
      {
        type: 'bl_ds_init',
        fields: { VAR: { id: vId('parent') }, KIND: 'map' },
      },
    ]),
  ]),

  'starter-tut-07-dfs': makeWorkspace(['visited', 'trail'], [
    chain([
      { type: 'bl_start' },
      {
        type: 'bl_ds_init',
        fields: { VAR: { id: vId('visited') }, KIND: 'set' },
      },
      {
        type: 'bl_ds_init',
        fields: { VAR: { id: vId('trail') }, KIND: 'stack' },
      },
    ]),
  ]),

  'starter-chal-08': makeWorkspace([], [chain([{ type: 'bl_start' }])]),
  'starter-chal-09': makeWorkspace(['target'], [
    chain([{ type: 'bl_start' }, bSet('target', bNum(1))]),
  ]),

  // Verified Complete Reference Solutions for every tutorial & challenge level
  'ref-tut-01': makeWorkspace([], [
    chain([
      { type: 'bl_start' },
      bWhile('UNTIL', bSensorBool('at_goal'), [
        bIf(bSensorBool('has_switch_here'), [{ type: 'bl_toggle_switch' }]),
        bIf(
          bCanMove('front'),
          [{ type: 'bl_move_forward' }],
          [{ type: 'bl_turn', fields: { DIR: 'RIGHT' } }]
        ),
      ]),
    ]),
  ]),

  'ref-tut-02': makeWorkspace([], [
    chain([
      { type: 'bl_start' },
      bWhile('UNTIL', bSensorBool('at_goal'), [
        bIf(bSensorBool('has_item_here'), [{ type: 'bl_pick_up' }]),
        bIf(
          bCanMove('front'),
          [{ type: 'bl_move_forward' }],
          [{ type: 'bl_turn', fields: { DIR: 'RIGHT' } }]
        ),
      ]),
    ]),
  ]),

  'ref-tut-03': makeWorkspace(['target'], [
    chain([
      { type: 'bl_start' },
      bSet('target', bNum(1)),
      bWhile(
        'UNTIL',
        bAnd(bSensorBool('at_goal'), bCmp('GT', bVar('target'), bNum(3))),
        [
          bIf(bCmp('EQ', bSensorNum('beacon_here'), bVar('target')), [
            { type: 'bl_activate_beacon' },
            bChange('target', 1),
          ]),
          bIf(
            bCanMove('front'),
            [{ type: 'bl_move_forward' }],
            [{ type: 'bl_turn', fields: { DIR: 'RIGHT' } }]
          ),
        ]
      ),
    ]),
  ]),

  'ref-tut-04': makeWorkspace([], [
    {
      type: 'procedures_defnoreturn',
      fields: { NAME: '探索北側支線' },
      inputs: {
        STACK: {
          block: chain([
            { type: 'bl_turn', fields: { DIR: 'LEFT' } },
            bRepeat(2, [{ type: 'bl_move_forward' }]),
            { type: 'bl_pick_up' },
            { type: 'bl_turn', fields: { DIR: 'LEFT' } },
            { type: 'bl_turn', fields: { DIR: 'LEFT' } },
            bRepeat(2, [{ type: 'bl_move_forward' }]),
            { type: 'bl_turn', fields: { DIR: 'LEFT' } },
          ]),
        },
      },
    },
    chain([
      { type: 'bl_start' },
      bRepeat(2, [{ type: 'bl_move_forward' }]),
      {
        type: 'procedures_callnoreturn',
        extraState: { name: '探索北側支線' },
      },
      bRepeat(4, [{ type: 'bl_move_forward' }]),
      {
        type: 'procedures_callnoreturn',
        extraState: { name: '探索北側支線' },
      },
      { type: 'bl_move_forward' },
      { type: 'bl_unlock_door' },
      { type: 'bl_move_forward' },
      { type: 'bl_turn', fields: { DIR: 'RIGHT' } },
      { type: 'bl_move_forward' },
    ]),
  ]),

  'ref-tut-05': makeWorkspace(['backtrack'], [
    chain([
      { type: 'bl_start' },
      {
        type: 'bl_ds_init',
        fields: { VAR: { id: vId('backtrack') }, KIND: 'stack' },
      },
      { type: 'bl_move_forward' },
      bWhile('UNTIL', bSensorBool('has_item_here'), [
        {
          type: 'bl_ds_push',
          fields: { VAR: { id: vId('backtrack') } },
          inputs: { VAL: { block: bSensorCoord('robot_coord') } },
        },
        bIf(
          bCanMove('front'),
          [{ type: 'bl_move_forward' }],
          [
            bIf(
              bCanMove('right'),
              [
                { type: 'bl_turn', fields: { DIR: 'RIGHT' } },
                { type: 'bl_move_forward' },
              ],
              [
                { type: 'bl_turn', fields: { DIR: 'LEFT' } },
                { type: 'bl_move_forward' },
              ]
            ),
          ]
        ),
      ]),
      { type: 'bl_pick_up' },
      bWhile(
        'UNTIL',
        { type: 'bl_ds_empty', fields: { VAR: { id: vId('backtrack') } } },
        [
          {
            type: 'bl_move_to_coord',
            inputs: {
              COORD: {
                block: {
                  type: 'bl_ds_pop',
                  fields: { VAR: { id: vId('backtrack') } },
                },
              },
            },
          },
        ]
      ),
      { type: 'bl_use_portal' },
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'W' } }]),
    ]),
  ]),

  'ref-tut-06-bfs': buildBfsWorkspace(true),
  'ref-tut-07-dfs': buildDfsBacktrackWorkspace(),

  'ref-chal-08': makeWorkspace([], [
    chain([
      { type: 'bl_start' },
      bRepeat(3, [{ type: 'bl_move_cardinal', fields: { DIR: 'E' } }]),
      { type: 'bl_pick_up' },
      { type: 'bl_move_cardinal', fields: { DIR: 'E' } },
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'S' } }]),
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'E' } }]),
      { type: 'bl_unlock_door' },
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'N' } }]),
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'E' } }]),
      { type: 'bl_pick_up' },
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'W' } }]),
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'S' } }]),
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'E' } }]),
      { type: 'bl_unlock_door' },
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'S' } }]),
      { type: 'bl_use_portal' },
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'S' } }]),
    ]),
  ]),

  'ref-chal-09': makeWorkspace([], [
    chain([
      { type: 'bl_start' },
      bRepeat(3, [{ type: 'bl_move_cardinal', fields: { DIR: 'E' } }]),
      { type: 'bl_activate_beacon' },
      { type: 'bl_move_cardinal', fields: { DIR: 'W' } },
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'S' } }]),
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'W' } }]),
      { type: 'bl_toggle_switch' },
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'E' } }]),
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'N' } }]),
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'E' } }]),
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'S' } }]),
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'E' } }]),
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'N' } }]),
      { type: 'bl_activate_beacon' },
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'S' } }]),
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'E' } }]),
      bRepeat(2, [{ type: 'bl_move_cardinal', fields: { DIR: 'S' } }]),
      bRepeat(8, [{ type: 'bl_move_cardinal', fields: { DIR: 'W' } }]),
      { type: 'bl_activate_beacon' },
      bRepeat(7, [{ type: 'bl_move_cardinal', fields: { DIR: 'E' } }]),
    ]),
  ]),

  // Empirical Analysis Algorithm Presets
  'algo-bfs': buildBfsWorkspace(false),
  'algo-dfs': buildDfsBacktrackWorkspace(),
  'algo-wall-follower': buildWallFollowerWorkspace(),
  'algo-naive-rescan': buildNaiveRescanWorkspace(),
};

export interface AlgorithmPresetMeta {
  id: string;
  label: string;
  shortDesc: string;
}

export const EMPIRICAL_ALGORITHM_PRESETS: AlgorithmPresetMeta[] = [
  {
    id: 'current-workspace',
    label: '目前工作區積木程式',
    shortDesc: '直接測試你在右側積木編輯器組裝的程式',
  },
  {
    id: 'algo-bfs',
    label: '對照範本 A：BFS 廣度優先搜尋 (Queue + Set + Map)',
    shortDesc: '典型與最差操作量、空間用量皆呈 O(N) 線性成長',
  },
  {
    id: 'algo-wall-follower',
    label: '對照範本 B：右手貼牆法 (無資料結構記憶)',
    shortDesc: '空間用量 O(1) 常數級；但在含環狀迴路的複雜地圖會失敗或超時',
  },
  {
    id: 'algo-naive-rescan',
    label: '對照範本 C：每步重掃描搜尋 (Naive Rescan)',
    shortDesc: '每走一步都重新做全圖搜尋，操作量呈 O(N² / 超線性) 快速膨脹',
  },
];
