import Phaser from 'phaser';
import { useEffect, useRef, useState } from 'react';
import type { LevelDefinition, WorldSnapshot } from '../core/types';
import { type HoverCellInfo, LabMazeScene } from './LabMazeScene';

interface PhaserMazeCanvasProps {
  level: LevelDefinition;
  snapshot: WorldSnapshot;
  animateStep: boolean;
  showWitnessRoute?: boolean;
}

export function PhaserMazeCanvas({
  level,
  snapshot,
  animateStep,
  showWitnessRoute = false,
}: PhaserMazeCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const sceneRef = useRef<LabMazeScene | null>(null);
  const [hoverInfo, setHoverInfo] = useState<HoverCellInfo | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new LabMazeScene();
    scene.setHoverCallback(setHoverInfo);
    sceneRef.current = scene;

    const game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent: el,
      width: Math.max(320, el.clientWidth || 560),
      height: Math.max(280, el.clientHeight || 420),
      backgroundColor: '#0D141C',
      antialias: true,
      scene: [scene],
      audio: { noAudio: true },
      banner: false,
    });
    gameRef.current = game;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        const h = Math.floor(entry.contentRect.height);
        if (w > 40 && h > 40 && gameRef.current) {
          gameRef.current.scale.resize(w, h);
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      sceneRef.current = null;
      game.destroy(true);
      gameRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.renderSnapshot(snapshot, {
      animate: animateStep,
      reachGoal: level.objectives.reachGoal,
      requiredCrystals: level.objectives.requiredCrystals,
      requiredBeacons: level.objectives.requiredBeaconCount,
      startPos: { x: level.start.x, y: level.start.y },
      witnessRoute: level.pcgMeta?.witnessRoute ?? [],
      showWitness: showWitnessRoute,
    });
  }, [snapshot, level, animateStep, showWitnessRoute]);

  return (
    <div className="phaser-stage-wrap" id="phaser-maze-stage">
      <div ref={containerRef} className="phaser-canvas-host" />
      <div className="phaser-stage-footer">
        <div className="map-legend-bar">
          <span className="legend-chip">
            <i className="dot dot-visited" /> 已踏足軌跡
          </span>
          <span className="legend-chip">
            <i className="dot dot-radar" /> 雷達探測格
          </span>
          <span className="legend-chip">
            <i className="dot dot-frontier" /> 佇列 / 堆疊前緣
          </span>
          <span className="legend-chip">
            <i className="dot dot-mud" /> 泥沼 (耗能 3)
          </span>
        </div>
        <div className="hover-coord-readout">
          {hoverInfo
            ? `座標 (${hoverInfo.x}, ${hoverInfo.y}) · ${hoverInfo.summary}`
            : `地圖尺寸 ${level.width}×${level.height} · 滑鼠移至格子查看詳情`}
        </div>
      </div>
    </div>
  );
}
