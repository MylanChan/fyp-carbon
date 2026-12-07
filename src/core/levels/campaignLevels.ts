import type { CellConfig, Direction, LevelDefinition } from '../types';

function buildGridFromAscii(rows: string[]): {
  width: number;
  height: number;
  start: { x: number; y: number };
  goal: { x: number; y: number };
  cells: CellConfig[][];
  crystals: number;
  beacons: number;
} {
  const height = rows.length;
  const width = rows[0].length;
  let start = { x: 1, y: 1 };
  let goal = { x: width - 2, y: height - 2 };
  let crystals = 0;
  let beacons = 0;

  const cells: CellConfig[][] = rows.map((row, y) => {
    if (row.length !== width) {
      throw new Error(`Row ${y} width mismatch: expected ${width}, got ${row.length}`);
    }
    return Array.from(row).map((ch, x): CellConfig => {
      switch (ch) {
        case '#':
          return { terrain: 'wall' };
        case '~':
          return { terrain: 'mud' };
        case 'S':
          start = { x, y };
          return { terrain: 'floor' };
        case 'G':
          goal = { x, y };
          return { terrain: 'floor' };
        case 'C':
          crystals += 1;
          return { terrain: 'floor', crystal: true };
        case 'a':
          return { terrain: 'floor', keyColor: 'amber' };
        case 'A':
          return { terrain: 'floor', doorColor: 'amber', doorUnlocked: false };
        case 'b':
          return { terrain: 'floor', keyColor: 'cyan' };
        case 'B':
          return { terrain: 'floor', doorColor: 'cyan', doorUnlocked: false };
        case 'x':
          return { terrain: 'floor', switchId: 1 };
        case 'X':
          return { terrain: 'floor', laserChannel: 1, laserOpen: false };
        case 'p':
          return { terrain: 'floor', portalChannel: 'A' };
        case 'e':
          return { terrain: 'floor', energyPod: 6 };
        case '1':
        case '2':
        case '3':
          beacons += 1;
          return { terrain: 'floor', beaconOrder: Number(ch) };
        case '.':
        default:
          return { terrain: 'floor' };
      }
    });
  });

  return { width, height, start, goal, cells, crystals, beacons };
}

function makeCampaignLevel(spec: {
  id: string;
  numberLabel: string;
  title: string;
  subtitle: string;
  category: 'tutorial' | 'challenge';
  conceptTags: string[];
  missionType: LevelDefinition['missionType'];
  startDir: Direction;
  reachGoal?: boolean;
  ascii: string[];
  maxEnergy: number;
  maxSteps: number;
  requiredCrystals?: number;
  requiredBeaconCount?: number;
  starterTemplateId: string;
  referenceTemplateId: string;
  tutorialGuide: NonNullable<LevelDefinition['tutorialGuide']>;
}): LevelDefinition {
  const parsed = buildGridFromAscii(spec.ascii);
  return {
    id: spec.id,
    numberLabel: spec.numberLabel,
    title: spec.title,
    subtitle: spec.subtitle,
    category: spec.category,
    conceptTags: spec.conceptTags,
    missionType: spec.missionType,
    width: parsed.width,
    height: parsed.height,
    start: {
      x: parsed.start.x,
      y: parsed.start.y,
      dir: spec.startDir,
    },
    goal: parsed.goal,
    cells: parsed.cells,
    objectives: {
      reachGoal: spec.reachGoal ?? true,
      requiredCrystals: spec.requiredCrystals ?? parsed.crystals,
      requiredBeaconCount: spec.requiredBeaconCount ?? parsed.beacons,
      maxEnergy: spec.maxEnergy,
      maxSteps: spec.maxSteps,
    },
    starterTemplateId: spec.starterTemplateId,
    referenceTemplateId: spec.referenceTemplateId,
    tutorialGuide: spec.tutorialGuide,
  };
}

export const CAMPAIGN_LEVELS: LevelDefinition[] = [
  makeCampaignLevel({
    id: 'tut-01-conditionals',
    numberLabel: '教學 01',
    title: '條件判斷：雷射閘門與轉向感測',
    subtitle: '認識 if / else 分支與環境感測器',
    category: 'tutorial',
    conceptTags: ['條件判斷', '感測器', '開關與雷射'],
    missionType: 'switch_laser_sync',
    startDir: 'E',
    ascii: [
      '#######',
      '#S..x.#',
      '#####.#',
      '#G..X.#',
      '#######',
    ],
    maxEnergy: 20,
    maxSteps: 30,
    starterTemplateId: 'starter-tut-01',
    referenceTemplateId: 'ref-tut-01',
    tutorialGuide: {
      concept: '條件判斷 (Conditionals)',
      summary:
        '終點前方的走廊被第 1 頻道雷射屏障封鎖！角色必須根據「腳下是否有開關」以及「前方是否可通行」動態決定動作。',
      steps: [
        '在迴圈或步驟中，使用「如果 腳下有開關 → 切換開關」關閉紅色雷射屏障。',
        '使用「如果 前方可通行 → 向前移動，否則 → 向右轉」讓角色沿轉角自動轉彎。',
        '按下「執行程式」並試著用下方「逐步回放」觀察每次條件判斷的真假值！',
      ],
      hint: '轉角處面向東方與南方時，向右轉即可順時針轉入下層走廊。',
      strategyNote: '單純直線前進會撞牆或觸發雷射；透過條件感測可讓同一段規則適應不同地形格。',
    },
  }),

  makeCampaignLevel({
    id: 'tut-02-loops',
    numberLabel: '教學 02',
    title: '迴圈控制：螺旋結晶巡航',
    subtitle: '以 while 條件迴圈取代重複積木並蒐集全部結晶',
    category: 'tutorial',
    conceptTags: ['迴圈 Loops', '結晶蒐集'],
    missionType: 'collect_and_exit',
    startDir: 'E',
    ascii: [
      '#########',
      '#S..C..C#',
      '#######.#',
      '#...G.#.#',
      '#.#####.#',
      '#C......#',
      '#########',
    ],
    maxEnergy: 40,
    maxSteps: 60,
    starterTemplateId: 'starter-tut-02',
    referenceTemplateId: 'ref-tut-02',
    tutorialGuide: {
      concept: '迴圈 (Loops)',
      summary:
        '這條向內收斂的螺旋通道共有 3 顆資料結晶，必須全部拾取後終點傳送門才會啟動。',
      steps: [
        '使用「重複直到 抵達終點」作為外層主迴圈。',
        '每到一格先檢查「如果 腳下有可拾取物品 → 拾取物品」。',
        '若前方可通行則「向前移動」，否則「向右轉」即可沿螺旋走完全程！',
      ],
      hint: '記得在抵達下一格後也要檢查拾取物品，確保不漏掉轉角處的資料結晶。',
      strategyNote: '任務要求先集滿 3 顆結晶再進終點，迴圈能將 16 步移動濃縮為 6 個積木。',
    },
  }),

  makeCampaignLevel({
    id: 'tut-03-variables',
    numberLabel: '教學 03',
    title: '變數狀態：環狀信標依序校準',
    subtitle: '利用變數紀錄目標編號，避免錯誤順序觸發警報',
    category: 'tutorial',
    conceptTags: ['變數 Variables', '依序信標 1→2→3'],
    missionType: 'ordered_beacons',
    startDir: 'E',
    ascii: [
      '#########',
      '#S.3...1#',
      '#.#####.#',
      '#.#...#.#',
      '#2..G...#',
      '#########',
    ],
    maxEnergy: 48,
    maxSteps: 65,
    starterTemplateId: 'starter-tut-03',
    referenceTemplateId: 'ref-tut-03',
    tutorialGuide: {
      concept: '變數 (Variables)',
      summary:
        '環狀走廊上有 1、2、3 號信標，但順時針出發會先經過「3 號」才遇到「1 號」！若不按 1 → 2 → 3 順序校準會立即失敗。',
      steps: [
        '建立變數 `target` 並初始化為 `1`（代表目前要尋找的信標編號）。',
        '繞環巡航時，判斷「如果 腳下信標編號 == target」才執行「校準信標」，並將 `target` 加 1。',
        '當 `target > 3`（三個信標皆完成）且位於終點分支入口時，轉入中央終點 G！',
      ],
      hint: '在回放面板的「變數與狀態檢視器」中，可以即時看到 `target` 從 1 遞增到 4 的過程。',
      strategyNote: '不能見到機關就觸發！必須用變數保存跨步驟的任務階段（State Variable）。',
    },
  }),

  makeCampaignLevel({
    id: 'tut-04-functions',
    numberLabel: '教學 04',
    title: '函式封裝：雙支線鑰匙與結晶回收',
    subtitle: '定義可重用的支線探索副程式，解鎖琥珀門禁',
    category: 'tutorial',
    conceptTags: ['函式 Functions', '鑰匙與門鎖', '模組重用'],
    missionType: 'key_door_unlock',
    startDir: 'E',
    ascii: [
      '###########',
      '#..a.#.C..#',
      '###.###.###',
      '#S.......A#',
      '#########G#',
      '###########',
    ],
    maxEnergy: 45,
    maxSteps: 60,
    requiredCrystals: 1,
    starterTemplateId: 'starter-tut-04',
    referenceTemplateId: 'ref-tut-04',
    tutorialGuide: {
      concept: '函式 (Functions)',
      summary:
        '主幹道北側有兩條結構完全相同的支線凹槽：左支線藏有「琥珀鑰匙」，右支線藏有「資料結晶」，末端還有上鎖的琥珀門禁。',
      steps: [
        '定義一個函式 `探索北側支線`：向左轉走進支線 2 步 → 拾取物品 → 迴轉走回主幹道 → 轉回面向東方。',
        '在主程式中前進至第一個支線口呼叫 `探索北側支線`（取得鑰匙），再前進至第二個支線口再次呼叫同一個函式（取得結晶）！',
        '抵達琥珀門前執行「開啟門鎖」，前進後轉向南方進入終點。',
      ],
      hint: '左支線入口在 x=3，右支線入口在 x=7，兩者深度皆為 2 格。',
      strategyNote: '將重複的「進入支線 → 採集 → 折返復位」抽成函式，不僅減少一半積木，也讓主流程一目了然。',
    },
  }),

  makeCampaignLevel({
    id: 'tut-05-datastructures',
    numberLabel: '教學 05',
    title: '基本資料結構：堆疊記憶與量子折返',
    subtitle: '用堆疊 (Stack) 記錄前進軌跡，採集深處結晶後精準倒退回傳送陣',
    category: 'tutorial',
    conceptTags: ['資料結構', '堆疊 Stack', '量子傳送陣'],
    missionType: 'collect_and_exit',
    startDir: 'E',
    ascii: [
      '###########',
      '#Sp...#C..#',
      '#####.#.#.#',
      '#G.p#.....#',
      '###########',
    ],
    maxEnergy: 45,
    maxSteps: 60,
    starterTemplateId: 'starter-tut-05',
    referenceTemplateId: 'ref-tut-05',
    tutorialGuide: {
      concept: '基本資料結構 (Stack / List)',
      summary:
        '終點位於封閉的左下艙室，唯一入口是返回起點旁的量子傳送陣 p！你需要先深入右側曲折通道取得結晶，再沿原路折返啟動傳送陣。',
      steps: [
        '建立一個「堆疊 (Stack)」變數 `backtrack` 來記錄走過的座標。',
        '從傳送陣出發前往結晶時，每移動一步前先把目前座標推入 `backtrack` 堆疊。',
        '拾取結晶後，只要 `backtrack` 不為空，就不斷彈出 (`pop`) 頂端座標並移動回去，最後啟動傳送陣躍遷至終點走廊！',
      ],
      hint: '堆疊具有「後進先出 (LIFO)」特性，最後走進去的座標會最先被彈出，天然對應原路折返！',
      strategyNote: '當任務需要「深入未知分支再回到樞紐點」時，Stack 是最核心的軌跡記憶結構。',
    },
  }),

  makeCampaignLevel({
    id: 'tut-06-bfs-pathfinding',
    numberLabel: '教學 06（路徑搜尋 I）',
    title: '廣度優先搜尋 (BFS)：泥沼環狀迷宮最短路徑',
    subtitle: '使用佇列 (Queue) + 已造訪集合 + 父節點字典找出最低耗能最短路徑',
    category: 'tutorial',
    conceptTags: ['路徑搜尋 I', 'BFS 廣度優先', '佇列 Queue', '能量預算'],
    missionType: 'energy_budget_route',
    startDir: 'E',
    ascii: [
      '###########',
      '#S..~~~...#',
      '#.#.###.#.#',
      '#.#.....#.#',
      '#.###.###.#',
      '#...#...G.#',
      '###########',
    ],
    maxEnergy: 13,
    maxSteps: 40,
    starterTemplateId: 'starter-tut-06-bfs',
    referenceTemplateId: 'ref-tut-06-bfs',
    tutorialGuide: {
      concept: '路徑搜尋 I — 廣度優先搜尋 (BFS)',
      summary:
        '此關卡只有 13 點嚴格能量預算！上層捷徑佈滿高耗能泥沼（每格耗能 3），而貼牆走外圈又會繞遠路耗盡能量。唯有找出避開泥沼的最短路徑（11 步）才能通關！',
      steps: [
        '初始化佇列 `queue`、已造訪集合 `visited` 與父節點字典 `parent`，將起點座標加入 `queue` 與 `visited`。',
        '當 `queue` 不為空時取出前端座標 `cur`；若 `cur == 終點座標` 則結束搜尋。否則檢查 N/E/S/W 四個鄰格（移動耗能 == 1 且未造訪），加入 `queue` 並記錄 `parent[next] = cur`。',
        '利用 `parent` 從終點反向回推至起點存入 `pathStack`，最後依序彈出座標移動至終點！',
      ],
      hint: '執行時請觀察 2D 地圖上的青色掃描波紋（搜尋擴展層）與琥珀色佇列前緣！你也可以切到「經驗複雜度分析」測試此 BFS 程式在不同地圖規模下的 O(N) 成長曲線。',
      strategyNote: '貼右牆法會走進上層泥沼耗盡能量；貼左牆法會繞外圈超過能量上限。BFS 能保證找到步數最少的安全路徑！',
    },
  }),

  makeCampaignLevel({
    id: 'tut-07-dfs-pathfinding',
    numberLabel: '教學 07（路徑搜尋 II）',
    title: '深度優先搜尋 (DFS)：環狀孤島全分支結晶探索',
    subtitle: '使用堆疊 (Stack) 與集合實作 DFS 回溯遍歷，破解貼牆法死角',
    category: 'tutorial',
    conceptTags: ['路徑搜尋 II', 'DFS 深度優先', '回溯法', '全圖遍歷'],
    missionType: 'collect_and_exit',
    startDir: 'E',
    reachGoal: false,
    ascii: [
      '###########',
      '#S..#C....#',
      '#.#...###.#',
      '#.#.#C#...#',
      '#.#...#.#.#',
      '#C..###.#.#',
      '#.......#C#',
      '###########',
    ],
    maxEnergy: 95,
    maxSteps: 110,
    starterTemplateId: 'starter-tut-07-dfs',
    referenceTemplateId: 'ref-tut-07-dfs',
    tutorialGuide: {
      concept: '路徑搜尋 II — 深度優先搜尋 (DFS 回溯遍歷)',
      summary:
        '任務目標改變：本關不設單一終點，你必須找齊散落在環狀迴路死巷與中央孤島的全部 4 顆資料結晶！傳統「右手貼牆法」只會繞局部牆面死循環，永遠漏掉孤島分支。',
      steps: [
        '使用集合 `visited` 記錄已踏足的座標，並使用堆疊 `trail` 保存當前探索路徑。',
        '每步先拾取腳下結晶；接著檢查四個方位的鄰格，若發現「可通行且不在 `visited` 中」的鄰格，將目前座標推入 `trail` 並踏入該新鄰格。',
        '若四面都沒有未造訪的可通行鄰格（抵達死巷底端），則從 `trail` 彈出上一個座標原路回溯（Backtrack），直到集滿全部 4 顆結晶即刻通關！',
      ],
      hint: '比較教學 06 (BFS) 與教學 07 (DFS)：BFS 像水波一圈圈找最短單一終點；DFS 則能讓實體角色連續深入每條分支再回溯，非常適合全圖多目標探勘！',
      strategyNote: '環狀拓撲（Cycles）會讓無記憶的貼牆搜尋陷入死循環；加入 `visited` 集合與 `trail` 回溯堆疊即可在 O(V) 步內完整覆蓋連通圖。',
    },
  }),

  makeCampaignLevel({
    id: 'chal-08-dual-keys',
    numberLabel: '挑戰 08',
    title: '策略挑戰：雙色門禁與量子躍遷',
    subtitle: '結合傳送陣、雙色鑰匙依賴順序與門鎖解謎',
    category: 'challenge',
    conceptTags: ['多階段規劃', '雙色鑰匙', '傳送陣'],
    missionType: 'key_door_unlock',
    startDir: 'E',
    ascii: [
      '###########',
      '#S..a.#..b#',
      '#####.#A###',
      '#p#.......#',
      '#.#.#####B#',
      '#G#.#####p#',
      '###########',
    ],
    maxEnergy: 60,
    maxSteps: 80,
    starterTemplateId: 'starter-chal-08',
    referenceTemplateId: 'ref-chal-08',
    tutorialGuide: {
      concept: '子目標順序規劃 (Subgoal Dependency)',
      summary:
        '青色鑰匙鎖在琥珀門 A 後方，而終點艙室需要透過青色門 B 後方的傳送陣 p 才能躍遷抵達！',
      steps: [
        '先取得上層的琥珀鑰匙 `a`，前往開啟琥珀門 `A` 取得青色鑰匙 `b`。',
        '南下開啟青色門 `B`，踏上傳送陣 `p` 躍遷至左側封閉艙室抵達終點 `G`！',
      ],
      hint: '你可以手寫模組化函式，或分段導航至每個子目標。',
      strategyNote: '無法直接對終點做單次平面搜尋，必須依「鑰匙 a → 門 A → 鑰匙 b → 門 B → 傳送陣 → G」調整策略。',
    },
  }),

  makeCampaignLevel({
    id: 'chal-09-laser-beacons',
    numberLabel: '挑戰 09',
    title: '策略挑戰：雷射同步與三段信標',
    subtitle: '開關機關與嚴格順序信標 (1 → 2 → 3) 的複合任務',
    category: 'challenge',
    conceptTags: ['複合機關', '開關雷射', '依序信標'],
    missionType: 'ordered_beacons',
    startDir: 'E',
    ascii: [
      '###########',
      '#S..1.#2..#',
      '###.#.#X###',
      '#x..#.....#',
      '#.#######.#',
      '#3......G.#',
      '###########',
    ],
    maxEnergy: 70,
    maxSteps: 90,
    starterTemplateId: 'starter-chal-09',
    referenceTemplateId: 'ref-chal-09',
    tutorialGuide: {
      concept: '狀態空間與順序約束 (State + Ordering)',
      summary:
        '第 2 號信標被雷射屏障 X 封鎖！你必須按 1 → 開關 x → 2 → 3 → 終點 G 的戰術順序行動。',
      steps: [
        '先校準 1 號信標，接著前往左中艙室切換開關 `x` 解除雷射 `X`。',
        '前往右上艙室校準 2 號信標，再南下校準 3 號信標並走向終點 `G`。',
      ],
      hint: '若先經過 3 號信標千萬不能提前啟動，否則會觸發順序錯誤！',
      strategyNote: '同時考驗空間路徑規劃與機關狀態切換順序。',
    },
  }),

  makeCampaignLevel({
    id: 'chal-10-cyclic-gauntlet',
    numberLabel: '挑戰 10',
    title: '終極挑戰：環狀泥沼迷宮演算法對決',
    subtitle: '13×11 多迴路迷宮，考驗搜尋演算法的能量效率與空間表現',
    category: 'challenge',
    conceptTags: ['演算法對決', 'BFS vs DFS', '能量最佳化'],
    missionType: 'energy_budget_route',
    startDir: 'E',
    ascii: [
      '#############',
      '#S..~...#...#',
      '#.#.###.#.#.#',
      '#.#...~...#.#',
      '#.###.###.#.#',
      '#.~.#...#...#',
      '###.#.#.###.#',
      '#...~.#.....#',
      '#.#####.###.#',
      '#.......#..G#',
      '#############',
    ],
    maxEnergy: 22,
    maxSteps: 75,
    starterTemplateId: 'starter-tut-06-bfs',
    referenceTemplateId: 'ref-tut-06-bfs',
    tutorialGuide: {
      concept: '演算法效率對決 (BFS vs DFS)',
      summary:
        '大型多環狀實驗室，到處都有泥沼陷阱與岔路迴圈，能量上限僅 22 點！直接套用你在教學 06 完成的通用 BFS 程式，看看它能否零修改直接破解這張複雜地圖！',
      steps: [
        '載入或編寫通用 BFS 搜尋積木（避開泥沼或優先選擇低耗能路徑）。',
        '執行並觀察佇列搜尋波紋如何在多迴路中精準鎖定 18 步乾淨路線。',
        '接著點擊上方「經驗複雜度分析」，測試你的程式在 7×7 到 17×17 共 36 張自動生成地圖上的成長表現！',
      ],
      hint: '在教學 06 寫好的通用 BFS 積木可以一字不改直接通過本關！這就是演算法泛化能力的威力。',
      strategyNote: '驗證你的演算法不是死背單一地圖步數，而是真正具備跨地圖泛化能力。',
    },
  }),
];
