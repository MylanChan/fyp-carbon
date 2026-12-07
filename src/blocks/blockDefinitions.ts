import * as Blockly from 'blockly';
import * as ZhHant from 'blockly/msg/zh-hant';

let initialized = false;

export const BLOCKLAB_THEME = Blockly.Theme.defineTheme('blocklab_dark', {
  name: 'blocklab_dark',
  base: Blockly.Themes.Classic,
  blockStyles: {
    action_blocks: {
      colourPrimary: '#1D6B53',
      colourSecondary: '#165240',
      colourTertiary: '#103D2F',
    },
    sensor_blocks: {
      colourPrimary: '#166275',
      colourSecondary: '#114B59',
      colourTertiary: '#0C3641',
    },
    logic_blocks: {
      colourPrimary: '#8F4F10',
      colourSecondary: '#703D0C',
      colourTertiary: '#542D09',
    },
    loop_blocks: {
      colourPrimary: '#7A5B0C',
      colourSecondary: '#5E4609',
      colourTertiary: '#463407',
    },
    math_blocks: {
      colourPrimary: '#2B5B7D',
      colourSecondary: '#214661',
      colourTertiary: '#173347',
    },
    text_blocks: {
      colourPrimary: '#2A645E',
      colourSecondary: '#204D48',
      colourTertiary: '#163834',
    },
    variable_blocks: {
      colourPrimary: '#9C3F2D',
      colourSecondary: '#7A3123',
      colourTertiary: '#5C241A',
    },
    ds_blocks: {
      colourPrimary: '#8C4128',
      colourSecondary: '#6D321F',
      colourTertiary: '#512517',
    },
    procedure_blocks: {
      colourPrimary: '#356148',
      colourSecondary: '#284B37',
      colourTertiary: '#1D3728',
    },
  },
  categoryStyles: {
    action_category: { colour: '#2CA07D' },
    sensor_category: { colour: '#2994AC' },
    logic_category: { colour: '#C97B2B' },
    loop_category: { colour: '#BA9129' },
    math_category: { colour: '#4A83AB' },
    variable_category: { colour: '#C95A44' },
    ds_category: { colour: '#B85B3C' },
    procedure_category: { colour: '#4E8264' },
  },
  componentStyles: {
    workspaceBackgroundColour: '#0E151D',
    toolboxBackgroundColour: '#141D26',
    toolboxForegroundColour: '#E2EBF4',
    flyoutBackgroundColour: '#18232F',
    flyoutForegroundColour: '#E2EBF4',
    flyoutOpacity: 0.98,
    scrollbarColour: '#32465A',
    insertionMarkerColour: '#F6AD55',
    insertionMarkerOpacity: 0.55,
    scrollbarOpacity: 0.75,
    cursorColour: '#4FD1C5',
  },
  fontStyle: {
    family: '"IBM Plex Sans", "Noto Sans TC", sans-serif',
    weight: '600',
    size: 12,
  },
});

export function initBlockLabBlocks(): void {
  if (initialized) return;
  initialized = true;

  Blockly.setLocale({ ...(ZhHant as unknown as Record<string, string>) });

  const customBlocks = [
    // Entry point
    {
      type: 'bl_start',
      message0: '當程式開始執行',
      nextStatement: null,
      style: 'action_blocks',
      tooltip: '迷宮機器人程式的起始點',
    },
    // Robot Actions
    {
      type: 'bl_move_forward',
      message0: '向前移動 1 步',
      previousStatement: null,
      nextStatement: null,
      style: 'action_blocks',
      tooltip: '朝角色目前面向的方向前進一格（一般地板耗能 1，泥沼耗能 3）',
    },
    {
      type: 'bl_turn',
      message0: '%1',
      args0: [
        {
          type: 'field_dropdown',
          name: 'DIR',
          options: [
            ['向左轉 ↺', 'LEFT'],
            ['向右轉 ↻', 'RIGHT'],
          ],
        },
      ],
      previousStatement: null,
      nextStatement: null,
      style: 'action_blocks',
      tooltip: '原地旋轉角色面向（不消耗能量）',
    },
    {
      type: 'bl_move_cardinal',
      message0: '朝方位 %1 移動 1 步',
      args0: [
        {
          type: 'field_dropdown',
          name: 'DIR',
          options: [
            ['北 (N ↑)', 'N'],
            ['東 (E →)', 'E'],
            ['南 (S ↓)', 'S'],
            ['西 (W ←)', 'W'],
          ],
        },
      ],
      previousStatement: null,
      nextStatement: null,
      style: 'action_blocks',
      tooltip: '直接轉向指定方位並前進 1 格',
    },
    {
      type: 'bl_move_to_coord',
      message0: '移動至相鄰座標 %1',
      args0: [
        {
          type: 'input_value',
          name: 'COORD',
        },
      ],
      previousStatement: null,
      nextStatement: null,
      style: 'action_blocks',
      tooltip: '移動至與目前位置相鄰的座標字串（格式 "x,y"），常用於 BFS / DFS 路徑移動',
    },
    {
      type: 'bl_pick_up',
      message0: '拾取腳下物品（結晶 / 鑰匙 / 能量艙）',
      previousStatement: null,
      nextStatement: null,
      style: 'action_blocks',
      tooltip: '拾取角色所在格子的資料結晶、鑰匙或能量補給艙',
    },
    {
      type: 'bl_unlock_door',
      message0: '開啟門鎖（需持有對應顏色鑰匙）',
      previousStatement: null,
      nextStatement: null,
      style: 'action_blocks',
      tooltip: '使用已持有的鑰匙解鎖前方或相鄰的上鎖門禁',
    },
    {
      type: 'bl_toggle_switch',
      message0: '切換腳下開關（控制雷射屏障）',
      previousStatement: null,
      nextStatement: null,
      style: 'action_blocks',
      tooltip: '切換所在格子的開關，解除或啟動同頻道的雷射屏障',
    },
    {
      type: 'bl_use_portal',
      message0: '啟動腳下量子傳送陣',
      previousStatement: null,
      nextStatement: null,
      style: 'action_blocks',
      tooltip: '站在傳送陣上時，躍遷至配對的另一端傳送陣（耗能 1）',
    },
    {
      type: 'bl_activate_beacon',
      message0: '校準腳下編號信標',
      previousStatement: null,
      nextStatement: null,
      style: 'action_blocks',
      tooltip: '必須按照 1 → 2 → 3 遞增順序校準信標',
    },
    {
      type: 'bl_mark_path',
      message0: '在地圖標記規劃路徑座標 %1',
      args0: [
        {
          type: 'input_value',
          name: 'COORD',
        },
      ],
      previousStatement: null,
      nextStatement: null,
      style: 'action_blocks',
      tooltip: '在 2D 地圖上高亮顯示演算法規劃出的路徑座標',
    },
    {
      type: 'bl_log',
      message0: '輸出觀測訊息 %1',
      args0: [
        {
          type: 'input_value',
          name: 'MSG',
        },
      ],
      previousStatement: null,
      nextStatement: null,
      style: 'action_blocks',
      tooltip: '在回放紀錄中輸出變數或除錯文字',
    },

    // Sensors & Map Radar
    {
      type: 'bl_can_move',
      message0: '%1 可通行？',
      args0: [
        {
          type: 'field_dropdown',
          name: 'REL_DIR',
          options: [
            ['前方', 'front'],
            ['左方', 'left'],
            ['右方', 'right'],
            ['後方', 'back'],
          ],
        },
      ],
      output: 'Boolean',
      style: 'sensor_blocks',
      tooltip: '檢查相對於角色面向的鄰格是否無牆壁、無未解鎖門禁且無啟動中雷射',
    },
    {
      type: 'bl_sensor_bool',
      message0: '%1',
      args0: [
        {
          type: 'field_dropdown',
          name: 'SENSOR',
          options: [
            ['已抵達終點？', 'at_goal'],
            ['腳下有可拾取物品？', 'has_item_here'],
            ['前方有上鎖門禁？', 'has_locked_door_ahead'],
            ['前方有啟動中雷射？', 'has_laser_ahead'],
            ['腳下有開關？', 'has_switch_here'],
            ['腳下有傳送陣？', 'has_portal_here'],
          ],
        },
      ],
      output: 'Boolean',
      style: 'sensor_blocks',
      tooltip: '感測角色周遭的機關與任務狀態',
    },
    {
      type: 'bl_sensor_num',
      message0: '讀取數值 %1',
      args0: [
        {
          type: 'field_dropdown',
          name: 'SENSOR',
          options: [
            ['角色目前 X 座標', 'robot_x'],
            ['角色目前 Y 座標', 'robot_y'],
            ['終點 X 座標', 'goal_x'],
            ['終點 Y 座標', 'goal_y'],
            ['剩餘能量', 'remaining_energy'],
            ['已蒐集結晶數', 'crystals_collected'],
            ['目標結晶總數', 'crystals_required'],
            ['腳下信標編號 (無則為 0)', 'beacon_here'],
            ['下一個應校準信標編號', 'next_beacon'],
            ['地圖寬度', 'map_width'],
            ['地圖高度', 'map_height'],
          ],
        },
      ],
      output: 'Number',
      style: 'sensor_blocks',
      tooltip: '讀取角色座標、能量或任務進度數值',
    },
    {
      type: 'bl_sensor_coord',
      message0: '讀取座標或方位 %1',
      args0: [
        {
          type: 'field_dropdown',
          name: 'SENSOR',
          options: [
            ['角色目前座標 "x,y"', 'robot_coord'],
            ['終點座標 "x,y"', 'goal_coord'],
            ['角色目前面向 (N/E/S/W)', 'robot_dir'],
          ],
        },
      ],
      output: 'String',
      style: 'sensor_blocks',
      tooltip: '取得字串格式的座標 "x,y" 或方位，方便存入佇列、堆疊與集合',
    },
    {
      type: 'bl_coord_make',
      message0: '組合座標 X: %1 Y: %2',
      args0: [
        { type: 'input_value', name: 'X', check: 'Number' },
        { type: 'input_value', name: 'Y', check: 'Number' },
      ],
      inputsInline: true,
      output: 'String',
      style: 'sensor_blocks',
      tooltip: '將 X 與 Y 整數組合成 "x,y" 座標字串',
    },
    {
      type: 'bl_coord_neighbor',
      message0: '座標 %1 往方位 %2 的鄰格座標',
      args0: [
        { type: 'input_value', name: 'COORD' },
        { type: 'input_value', name: 'DIR' },
      ],
      inputsInline: true,
      output: 'String',
      style: 'sensor_blocks',
      tooltip: '計算指定座標往 N / E / S / W 移動一格後的鄰格座標字串',
    },
    {
      type: 'bl_radar_walkable',
      message0: '雷達探測：座標 %1 可通行？',
      args0: [{ type: 'input_value', name: 'COORD' }],
      output: 'Boolean',
      style: 'sensor_blocks',
      tooltip: '掃描地圖上指定座標是否可通行（會在 2D 地圖上顯示青色掃描波紋）',
    },
    {
      type: 'bl_radar_cost',
      message0: '雷達探測：座標 %1 移動耗能',
      args0: [{ type: 'input_value', name: 'COORD' }],
      output: 'Number',
      style: 'sensor_blocks',
      tooltip: '查詢指定座標的耗能：一般地板為 1，泥沼為 3，牆壁或封鎖處為 999',
    },
    {
      type: 'bl_radar_feature',
      message0: '雷達探測：座標 %1 機關類型',
      args0: [{ type: 'input_value', name: 'COORD' }],
      output: 'String',
      style: 'sensor_blocks',
      tooltip: '回傳 goal / crystal / key / door / switch / laser / portal / beacon / mud / wall / floor',
    },

    // Neighbor direction loop for clean BFS/DFS
    {
      type: 'bl_for_each_dir',
      message0: '對四個方位 (N, E, S, W) 依序以變數 %1 執行',
      args0: [
        {
          type: 'field_variable',
          name: 'VAR',
          variable: 'd',
        },
      ],
      message1: '%1',
      args1: [
        {
          type: 'input_statement',
          name: 'DO',
        },
      ],
      previousStatement: null,
      nextStatement: null,
      style: 'loop_blocks',
      tooltip: '依序將變數設為 "N", "E", "S", "W" 並執行內部積木，最適合展開迷宮四方鄰格！',
    },

    // Data Structures: Queue, Stack, Set, Map, List
    {
      type: 'bl_ds_init',
      message0: '初始化變數 %1 為空的 %2',
      args0: [
        {
          type: 'field_variable',
          name: 'VAR',
          variable: 'queue',
        },
        {
          type: 'field_dropdown',
          name: 'KIND',
          options: [
            ['佇列 Queue (先進先出)', 'queue'],
            ['堆疊 Stack (後進先出)', 'stack'],
            ['集合 Set (不重複紀錄)', 'set'],
            ['字典 Map (鍵值對照表)', 'map'],
            ['清單 List (動態陣列)', 'list'],
          ],
        },
      ],
      previousStatement: null,
      nextStatement: null,
      style: 'ds_blocks',
      tooltip: '建立基本資料結構，用於路徑搜尋、軌跡記憶或父節點回推',
    },
    {
      type: 'bl_ds_push',
      message0: '將 %1 加入資料結構 %2',
      args0: [
        { type: 'input_value', name: 'VAL' },
        { type: 'field_variable', name: 'VAR', variable: 'queue' },
      ],
      inputsInline: true,
      previousStatement: null,
      nextStatement: null,
      style: 'ds_blocks',
      tooltip: '佇列：推入尾端 (enqueue)；堆疊：推入頂端 (push)；集合：加入不重複元素；清單：附加於尾端',
    },
    {
      type: 'bl_ds_pop',
      message0: '從 %1 取出並移除元素 (dequeue / pop)',
      args0: [
        { type: 'field_variable', name: 'VAR', variable: 'queue' },
      ],
      output: null,
      style: 'ds_blocks',
      tooltip: '佇列會取出最前端元素 (FIFO)；堆疊與清單會取出最頂端/尾端元素 (LIFO)',
    },
    {
      type: 'bl_ds_peek',
      message0: '查看 %1 下一個待取元素（不移除）',
      args0: [
        { type: 'field_variable', name: 'VAR', variable: 'queue' },
      ],
      output: null,
      style: 'ds_blocks',
      tooltip: '查看佇列前端或堆疊頂端的元素但不移除',
    },
    {
      type: 'bl_ds_set_at',
      message0: '在 %1 設定鍵或索引 %2 的值為 %3',
      args0: [
        { type: 'field_variable', name: 'VAR', variable: 'parent' },
        { type: 'input_value', name: 'KEY' },
        { type: 'input_value', name: 'VAL' },
      ],
      inputsInline: true,
      previousStatement: null,
      nextStatement: null,
      style: 'ds_blocks',
      tooltip: '在字典 Map 記錄 parent[next] = cur，或修改清單 List 指定索引位置的值',
    },
    {
      type: 'bl_ds_get',
      message0: '從 %1 讀取鍵或索引 %2 的值',
      args0: [
        { type: 'field_variable', name: 'VAR', variable: 'parent' },
        { type: 'input_value', name: 'KEY' },
      ],
      inputsInline: true,
      output: null,
      style: 'ds_blocks',
      tooltip: '讀取字典對應鍵值或清單指定索引（0 起算）的元素',
    },
    {
      type: 'bl_ds_has',
      message0: '%1 包含 %2 ？',
      args0: [
        { type: 'field_variable', name: 'VAR', variable: 'visited' },
        { type: 'input_value', name: 'KEY' },
      ],
      inputsInline: true,
      output: 'Boolean',
      style: 'ds_blocks',
      tooltip: '檢查集合 Set、字典 Map 或清單是否已記錄指定座標或元素',
    },
    {
      type: 'bl_ds_empty',
      message0: '%1 是否為空？',
      args0: [
        { type: 'field_variable', name: 'VAR', variable: 'queue' },
      ],
      output: 'Boolean',
      style: 'ds_blocks',
      tooltip: '檢查佇列、堆疊、集合、字典或清單目前是否沒有任何元素',
    },
    {
      type: 'bl_ds_size',
      message0: '%1 的元素數量',
      args0: [
        { type: 'field_variable', name: 'VAR', variable: 'queue' },
      ],
      output: 'Number',
      style: 'ds_blocks',
      tooltip: '取得資料結構目前已儲存的元素個數',
    },
  ];

  Blockly.defineBlocksWithJsonArray(customBlocks);
}
