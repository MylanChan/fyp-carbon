import Phaser from 'phaser';
import type { Direction, WorldSnapshot } from '../core/types';
import { parseCoordKey } from '../core/worldSimulator';
import { registerLabTextures } from './textureGenerator';

const TILE = 64;
const MARGIN_LEFT = 32;
const MARGIN_TOP = 32;

function dirToRadians(dir: Direction): number {
  switch (dir) {
    case 'E':
      return 0;
    case 'S':
      return Math.PI / 2;
    case 'W':
      return Math.PI;
    case 'N':
      return -Math.PI / 2;
  }
}

export interface HoverCellInfo {
  x: number;
  y: number;
  summary: string;
}

export class LabMazeScene extends Phaser.Scene {
  private boardContainer!: Phaser.GameObjects.Container;
  private tileLayer!: Phaser.GameObjects.Container;
  private overlayGraphics!: Phaser.GameObjects.Graphics;
  private entityLayer!: Phaser.GameObjects.Container;
  private robotSprite!: Phaser.GameObjects.Sprite;

  private currentSnapshot: WorldSnapshot | null = null;
  private reachGoalRequired = true;
  private witnessRoute: Array<{ x: number; y: number }> = [];
  private showWitness = false;
  private onHoverCell?: (info: HoverCellInfo | null) => void;
  private isReady = false;
  private lastGridSignature = '';

  constructor() {
    super({ key: 'LabMazeScene' });
  }

  setHoverCallback(cb: (info: HoverCellInfo | null) => void): void {
    this.onHoverCell = cb;
  }

  create(): void {
    registerLabTextures(this);

    this.boardContainer = this.add.container(0, 0);
    this.tileLayer = this.add.container(0, 0);
    this.overlayGraphics = this.add.graphics();
    this.entityLayer = this.add.container(0, 0);
    this.robotSprite = this.add.sprite(0, 0, 'robot_bot');
    this.robotSprite.setDepth(20);

    this.boardContainer.add([
      this.tileLayer,
      this.overlayGraphics,
      this.entityLayer,
      this.robotSprite,
    ]);

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.currentSnapshot || !this.onHoverCell) return;
      const localX =
        (pointer.x - this.boardContainer.x) / this.boardContainer.scaleX -
        MARGIN_LEFT;
      const localY =
        (pointer.y - this.boardContainer.y) / this.boardContainer.scaleY -
        MARGIN_TOP;
      const gx = Math.floor(localX / TILE);
      const gy = Math.floor(localY / TILE);
      if (
        gx >= 0 &&
        gx < this.currentSnapshot.width &&
        gy >= 0 &&
        gy < this.currentSnapshot.height
      ) {
        this.onHoverCell({
          x: gx,
          y: gy,
          summary: this.describeCell(this.currentSnapshot, gx, gy),
        });
      } else {
        this.onHoverCell(null);
      }
    });

    this.scale.on('resize', () => {
      if (this.currentSnapshot) {
        this.fitBoardToViewport(
          this.currentSnapshot.width,
          this.currentSnapshot.height
        );
      }
    });

    this.isReady = true;
    if (this.currentSnapshot) {
      this.renderSnapshot(this.currentSnapshot, {
        animate: false,
        reachGoal: this.reachGoalRequired,
        witnessRoute: this.witnessRoute,
        showWitness: this.showWitness,
      });
    }
  }

  private describeCell(snap: WorldSnapshot, x: number, y: number): string {
    const cell = snap.cells[y][x];
    const parts: string[] = [];
    if (cell.terrain === 'wall') parts.push('結構牆壁（不可通行）');
    else if (cell.terrain === 'mud') parts.push('高阻泥沼（耗能 3）');
    else parts.push('一般地板（耗能 1）');

    if (this.reachGoalRequired && x === snap.goal.x && y === snap.goal.y) {
      parts.push('終點傳送門');
    }
    if (cell.crystal) parts.push('資料結晶');
    if (cell.keyColor === 'amber') parts.push('琥珀鑰匙');
    if (cell.keyColor === 'cyan') parts.push('青色鑰匙');
    if (cell.doorColor) {
      const c = cell.doorColor === 'amber' ? '琥珀門禁' : '青色門禁';
      parts.push(`${c}（${cell.doorUnlocked ? '已開啟' : '上鎖中'}）`);
    }
    if (cell.switchId !== undefined) {
      parts.push(`第 ${cell.switchId} 頻道開關`);
    }
    if (cell.laserChannel !== undefined) {
      parts.push(
        `第 ${cell.laserChannel} 頻道雷射（${cell.laserOpen ? '已解除' : '封鎖中'}）`
      );
    }
    if (cell.portalChannel) {
      parts.push(`量子傳送陣 ${cell.portalChannel}`);
    }
    if (cell.beaconOrder !== undefined) {
      parts.push(`第 ${cell.beaconOrder} 號校準信標`);
    }
    if (cell.energyPod) {
      parts.push(`能量補給艙 (+${cell.energyPod})`);
    }
    return parts.join(' · ');
  }

  private fitBoardToViewport(gridW: number, gridH: number): void {
    const viewW = Math.max(200, this.scale.width);
    const viewH = Math.max(200, this.scale.height);
    const contentW = MARGIN_LEFT + gridW * TILE + 16;
    const contentH = MARGIN_TOP + gridH * TILE + 16;

    const scale = Math.min(
      1.12,
      (viewW - 20) / contentW,
      (viewH - 20) / contentH
    );
    this.boardContainer.setScale(scale);
    this.boardContainer.setPosition(
      Math.round((viewW - contentW * scale) / 2),
      Math.round((viewH - contentH * scale) / 2)
    );
  }

  renderSnapshot(
    snapshot: WorldSnapshot,
    opts: {
      animate?: boolean;
      reachGoal?: boolean;
      requiredCrystals?: number;
      requiredBeacons?: number;
      startPos?: { x: number; y: number };
      witnessRoute?: Array<{ x: number; y: number }>;
      showWitness?: boolean;
    } = {}
  ): void {
    const prevSnapshot = this.currentSnapshot;
    this.currentSnapshot = snapshot;
    this.reachGoalRequired = opts.reachGoal ?? true;
    this.witnessRoute = opts.witnessRoute ?? [];
    this.showWitness = Boolean(opts.showWitness);

    if (!this.isReady) return;

    const terrainSig = `${snapshot.width}x${snapshot.height}|` +
      snapshot.cells.map((r) => r.map((c) => c.terrain[0]).join('')).join('');

    if (terrainSig !== this.lastGridSignature) {
      this.lastGridSignature = terrainSig;
      this.rebuildBaseTerrainAndRulers(snapshot);
      this.fitBoardToViewport(snapshot.width, snapshot.height);
    }

    this.rebuildDynamicEntities(snapshot, opts);
    this.drawSearchAndPathOverlays(snapshot);
    this.updateRobotTransform(snapshot, prevSnapshot, Boolean(opts.animate));
  }

  private rebuildBaseTerrainAndRulers(snapshot: WorldSnapshot): void {
    this.tileLayer.removeAll(true);

    // Coordinate rulers along top (X) and left (Y)
    const labelStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: '"JetBrains Mono", monospace',
      fontSize: '13px',
      color: '#7C93AB',
    };

    for (let x = 0; x < snapshot.width; x++) {
      const tx = MARGIN_LEFT + x * TILE + TILE / 2;
      const t = this.add.text(tx, 14, String(x), labelStyle).setOrigin(0.5);
      this.tileLayer.add(t);
    }

    for (let y = 0; y < snapshot.height; y++) {
      const ty = MARGIN_TOP + y * TILE + TILE / 2;
      const t = this.add.text(14, ty, String(y), labelStyle).setOrigin(0.5);
      this.tileLayer.add(t);
    }

    for (let y = 0; y < snapshot.height; y++) {
      for (let x = 0; x < snapshot.width; x++) {
        const cell = snapshot.cells[y][x];
        const px = MARGIN_LEFT + x * TILE + TILE / 2;
        const py = MARGIN_TOP + y * TILE + TILE / 2;
        const texKey =
          cell.terrain === 'wall'
            ? 'tile_wall'
            : cell.terrain === 'mud'
              ? 'tile_mud'
              : 'tile_floor';
        const spr = this.add.sprite(px, py, texKey);
        this.tileLayer.add(spr);
      }
    }
  }

  private rebuildDynamicEntities(
    snapshot: WorldSnapshot,
    opts: {
      reachGoal?: boolean;
      requiredCrystals?: number;
      requiredBeacons?: number;
      startPos?: { x: number; y: number };
    }
  ): void {
    this.entityLayer.removeAll(true);

    if (opts.startPos) {
      const sx = MARGIN_LEFT + opts.startPos.x * TILE + TILE / 2;
      const sy = MARGIN_TOP + opts.startPos.y * TILE + TILE / 2;
      this.entityLayer.add(this.add.sprite(sx, sy, 'entity_start'));
    }

    const reqCrystals = opts.requiredCrystals ?? 0;
    const reqBeacons = opts.requiredBeacons ?? 0;
    const subObjectivesMet =
      snapshot.robot.crystalsCollected >= reqCrystals &&
      snapshot.robot.activatedBeacons.length >= reqBeacons;

    if (opts.reachGoal ?? true) {
      const gx = MARGIN_LEFT + snapshot.goal.x * TILE + TILE / 2;
      const gy = MARGIN_TOP + snapshot.goal.y * TILE + TILE / 2;
      const goalKey = subObjectivesMet
        ? 'entity_goal_active'
        : 'entity_goal_locked';
      this.entityLayer.add(this.add.sprite(gx, gy, goalKey));
    }

    for (let y = 0; y < snapshot.height; y++) {
      for (let x = 0; x < snapshot.width; x++) {
        const cell = snapshot.cells[y][x];
        const px = MARGIN_LEFT + x * TILE + TILE / 2;
        const py = MARGIN_TOP + y * TILE + TILE / 2;

        if (cell.portalChannel) {
          this.entityLayer.add(this.add.sprite(px, py, 'entity_portal'));
        }

        if (cell.switchId !== undefined) {
          const isOpen = Boolean(snapshot.switchStates[cell.switchId]);
          this.entityLayer.add(
            this.add.sprite(
              px,
              py,
              isOpen ? 'entity_switch_on' : 'entity_switch_off'
            )
          );
        }

        if (cell.laserChannel !== undefined) {
          this.entityLayer.add(
            this.add.sprite(
              px,
              py,
              cell.laserOpen ? 'entity_laser_open' : 'entity_laser_closed'
            )
          );
        }

        if (cell.doorColor) {
          const doorKey = cell.doorUnlocked
            ? 'entity_door_open'
            : cell.doorColor === 'amber'
              ? 'entity_door_amber'
              : 'entity_door_cyan';
          this.entityLayer.add(this.add.sprite(px, py, doorKey));
        }

        if (cell.beaconOrder !== undefined) {
          const done = snapshot.robot.activatedBeacons.includes(
            cell.beaconOrder
          );
          this.entityLayer.add(
            this.add.sprite(
              px,
              py,
              done ? 'entity_beacon_done' : 'entity_beacon_idle'
            )
          );
          const numTxt = this.add
            .text(px, py, done ? `✓${cell.beaconOrder}` : String(cell.beaconOrder), {
              fontFamily: '"JetBrains Mono", monospace',
              fontSize: '15px',
              fontStyle: 'bold',
              color: done ? '#34D399' : '#FBBF24',
            })
            .setOrigin(0.5);
          this.entityLayer.add(numTxt);
        }

        if (cell.keyColor) {
          this.entityLayer.add(
            this.add.sprite(
              px,
              py,
              cell.keyColor === 'amber'
                ? 'entity_key_amber'
                : 'entity_key_cyan'
            )
          );
        }

        if (cell.crystal) {
          this.entityLayer.add(this.add.sprite(px, py, 'entity_crystal'));
        }

        if (cell.energyPod) {
          this.entityLayer.add(this.add.sprite(px, py, 'entity_energy_pod'));
        }
      }
    }
  }

  private drawSearchAndPathOverlays(snapshot: WorldSnapshot): void {
    const g = this.overlayGraphics;
    g.clear();

    // 1. Radar inspected cells (cyan translucent scan tint)
    for (const key of snapshot.inspectedCoords) {
      const pt = parseCoordKey(key);
      if (!pt) continue;
      if (snapshot.cells[pt.y]?.[pt.x]?.terrain === 'wall') continue;
      const x0 = MARGIN_LEFT + pt.x * TILE + 4;
      const y0 = MARGIN_TOP + pt.y * TILE + 4;
      g.fillStyle(0x38bdf8, 0.14);
      g.fillRoundedRect(x0, y0, TILE - 8, TILE - 8, 6);
    }

    // 2. Frontier Queue / Stack cells (warm amber highlight frame)
    for (const key of snapshot.frontierCoords) {
      const pt = parseCoordKey(key);
      if (!pt) continue;
      const x0 = MARGIN_LEFT + pt.x * TILE + 5;
      const y0 = MARGIN_TOP + pt.y * TILE + 5;
      g.lineStyle(2.5, 0xf59e0b, 0.85);
      g.strokeRoundedRect(x0, y0, TILE - 10, TILE - 10, 6);
    }

    // 3. Planned / Reconstructed Path cells (emerald glow)
    for (const key of snapshot.markedPathCoords) {
      const pt = parseCoordKey(key);
      if (!pt) continue;
      const x0 = MARGIN_LEFT + pt.x * TILE + 10;
      const y0 = MARGIN_TOP + pt.y * TILE + 10;
      g.fillStyle(0x10b981, 0.25);
      g.fillRoundedRect(x0, y0, TILE - 20, TILE - 20, 8);
      g.lineStyle(2, 0x34d399, 0.8);
      g.strokeRoundedRect(x0, y0, TILE - 20, TILE - 20, 8);
    }

    // 4. Visited physical footprints
    g.fillStyle(0x4fd1c5, 0.55);
    for (const key of snapshot.visitedCoords) {
      const pt = parseCoordKey(key);
      if (!pt) continue;
      const cx = MARGIN_LEFT + pt.x * TILE + TILE / 2;
      const cy = MARGIN_TOP + pt.y * TILE + TILE / 2;
      g.fillCircle(cx, cy, 4);
    }

    // 5. Optional PCG Verified Witness Route polyline
    if (this.showWitness && this.witnessRoute.length >= 2) {
      g.lineStyle(4, 0xfbbf24, 0.78);
      g.beginPath();
      this.witnessRoute.forEach((pt, idx) => {
        const cx = MARGIN_LEFT + pt.x * TILE + TILE / 2;
        const cy = MARGIN_TOP + pt.y * TILE + TILE / 2;
        if (idx === 0) g.moveTo(cx, cy);
        else g.lineTo(cx, cy);
      });
      g.strokePath();
    }

    // 6. Failure collision indicator ring around robot
    if (snapshot.status === 'failed') {
      const rx = MARGIN_LEFT + snapshot.robot.x * TILE + TILE / 2;
      const ry = MARGIN_TOP + snapshot.robot.y * TILE + TILE / 2;
      g.lineStyle(4, 0xef4444, 0.95);
      g.strokeCircle(rx, ry, 28);
    } else if (snapshot.status === 'won') {
      const rx = MARGIN_LEFT + snapshot.robot.x * TILE + TILE / 2;
      const ry = MARGIN_TOP + snapshot.robot.y * TILE + TILE / 2;
      g.lineStyle(4, 0x34d399, 0.95);
      g.strokeCircle(rx, ry, 28);
    }
  }

  private updateRobotTransform(
    snapshot: WorldSnapshot,
    prev: WorldSnapshot | null,
    animate: boolean
  ): void {
    const targetX = MARGIN_LEFT + snapshot.robot.x * TILE + TILE / 2;
    const targetY = MARGIN_TOP + snapshot.robot.y * TILE + TILE / 2;
    const targetRot = dirToRadians(snapshot.robot.dir);

    this.tweens.killTweensOf(this.robotSprite);

    const moved =
      prev &&
      (prev.robot.x !== snapshot.robot.x ||
        prev.robot.y !== snapshot.robot.y ||
        prev.robot.dir !== snapshot.robot.dir);
    const manhattan = prev
      ? Math.abs(prev.robot.x - snapshot.robot.x) +
        Math.abs(prev.robot.y - snapshot.robot.y)
      : 0;

    if (animate && moved && manhattan <= 1) {
      this.robotSprite.setRotation(targetRot);
      this.tweens.add({
        targets: this.robotSprite,
        x: targetX,
        y: targetY,
        duration: 105,
        ease: 'Quad.easeOut',
      });
    } else {
      this.robotSprite.setPosition(targetX, targetY);
      this.robotSprite.setRotation(targetRot);
    }
  }
}
