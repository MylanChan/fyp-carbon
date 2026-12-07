# BlockLab — 積木編程迷宮與演算法觀測實驗室

專為程式初學者設計的 2D 積木編程迷宮遊戲與演算法實證實驗室（React + TypeScript + Phaser 3 + Google Blockly + Web Worker 隔離沙盒）。

## 核心功能架構

1. **積木編程 (Blockly Visual Programming)**
   - 支援關卡切換、拖曳組裝積木、一鍵執行或單步除錯，並提供清楚的通關統計與繁體中文錯誤原因診斷（撞牆、未解鎖門禁、觸發雷射、信標順序錯誤、能量耗盡、資源超限或子目標未完成）。
   - 透過 [`astCompiler.ts`](./src/blocks/astCompiler.ts) 將積木工作區編譯為具 `blockId` 映射的純 JSON 抽象語法樹（`ProgramAST`），完全不使用 `eval` 或 `new Function`。

2. **循序教學與策略挑戰關卡 ([`campaignLevels.ts`](./src/core/levels/campaignLevels.ts))**
   - **教學 01 — 條件判斷**：感測器與開關雷射同步。
   - **教學 02 — 迴圈控制**：螺旋走廊結晶巡航。
   - **教學 03 — 變數狀態**：利用狀態變數依序校準環狀信標 (`1 → 2 → 3`)。
   - **教學 04 — 函式封裝**：抽離重複支線採集與折返副程式解鎖門禁。
   - **教學 05 — 基本資料結構**：使用堆疊 (`Stack`) 記憶路徑並原路折返啟動量子傳送陣。
   - **教學 06 — 路徑搜尋 I (BFS)**：使用佇列 (`Queue`)、集合 (`Visited Set`) 與父節點字典 (`Parent Map`) 在嚴格能量預算與泥沼陷阱中尋找最短路徑。
   - **教學 07 — 路徑搜尋 II (DFS)**：在含環狀迴路與孤島死巷的多結晶迷宮中，以堆疊與集合實作深度優先回溯遍歷，破解貼牆法死循環。
   - **挑戰 08～10**：雙色門禁與傳送陣依賴、雷射與信標複合順序規劃、多迴路演算法對決。

3. **2D 遊戲呈現 ([`LabMazeScene.ts`](./src/game/LabMazeScene.ts) & [`textureGenerator.ts`](./src/game/textureGenerator.ts))**
   - 基於 **Phaser 3** 繪製高對比 2D 實驗室地圖、角色朝向頭燈與箭頭、座標尺規、動態門鎖/雷射/信標/結晶/泥沼/傳送陣，以及即時演算法視覺疊層（已踏足軌跡、雷達探測波紋、佇列/堆疊前緣與規劃路徑）。

4. **改進型 WFC 自動地圖生成 ([`wfcGenerator.ts`](./src/core/pcg/wfcGenerator.ts) & [`missionVerifier.ts`](./src/core/pcg/missionVerifier.ts))**
   - **CG-WFC (Constraint-Guided Wave Function Collapse)**：在傳統方向插槽 WFC 基礎上加入 `2×2` 反空曠廣場與反實心牆團塊結構約束、難度參數化非均勻夏農熵權重、波狀態快照堆疊回溯修復（Snapshot Backtracking）與連通迴路校準。
   - **決定論重現與多狀態驗證**：透過 `BL1|...` 配方碼與種子 PRNG 100% 重現相同地圖；生成後以多狀態空間 `(x, y, keys, doors, switches, crystals, pods, beacons)` Dijkstra 驗證任務必可於能量與步數上限內完成，並審計單純貼牆法是否失效。

5. **安全隔離執行與逐步回放 ([`interpreter.ts`](./src/core/vm/interpreter.ts) & [`sandboxRunner.ts`](./src/core/vm/sandboxRunner.ts))**
   - 於獨立 **Web Worker** 執行緒執行玩家 AST，強制限制最大操作數 (`maxOps`)、行動步數 (`maxWorldSteps`)、呼叫堆疊深度 (`maxCallDepth`)、資料結構記憶體總量 (`maxMemoryUnits`) 與看門狗硬體超時終止 (`worker.terminate()`)。
   - 支援時間軸拖曳、播放倍率切換、單步前進/後退，同步更新 2D 地圖狀態、呼叫堆疊變數、佇列/堆疊內容預覽與對應積木高亮。

6. **經驗複雜度分析 ([`empiricalAnalyzer.ts`](./src/core/analysis/empiricalAnalyzer.ts) & [`EmpiricalAnalysisView.tsx`](./src/components/EmpiricalAnalysisView.tsx))**
   - 在多種輸入規模（`7×7` 至 `17×17`，以平均可通行圖節點數 $N = V$ 度量）與多張同規則可比較地圖上批次執行同一程式。
   - 區分**典型觀測結果（中位數 $P_{50}$ 與四分位距 IQR）**與**最差觀測結果（最大值 $\max$）**的操作量與峰值空間成長。
   - 內建證據充分性檢核：當規模點數不足（$< 4$）、單規模樣本過少（$< 3$）、通關率過低、觸及沙盒上限遭截斷（Right-Censored）或對數迴歸擬合度不足（$R^2 < 0.72$）時，明確標示為 **`無法判定（證據不足）`** 並說明原因。

## 開發與測試指令

```bash
npm install
npm run dev      # 啟動開發伺服器
npm test         # 執行 Vitest 單元與端到端驗證測試
npm run lint     # 執行 Oxlint 靜態檢查
npm run build    # TypeScript 型別檢查與正式環境建置
```
