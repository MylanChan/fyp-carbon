import type Phaser from 'phaser';

const SIZE = 64;

function makeCanvas(
  scene: Phaser.Scene,
  key: string,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void
): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, SIZE, SIZE);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, SIZE, SIZE);
  draw(ctx, SIZE);
  tex.refresh();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function registerLabTextures(scene: Phaser.Scene): void {
  // 1. Floor tile
  makeCanvas(scene, 'tile_floor', (ctx, s) => {
    ctx.fillStyle = '#18232E';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#223140';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, s - 2, s - 2);

    // Subtle corner rivets
    ctx.fillStyle = '#28394A';
    const offs = [6, s - 8];
    for (const ox of offs) {
      for (const oy of offs) {
        ctx.fillRect(ox, oy, 2, 2);
      }
    }
  });

  // 2. Wall tile (3D raised bulkhead)
  makeCanvas(scene, 'tile_wall', (ctx, s) => {
    ctx.fillStyle = '#0B1016';
    ctx.fillRect(0, 0, s, s);

    // Lower face shadow
    roundRect(ctx, 2, 4, s - 4, s - 6, 6);
    ctx.fillStyle = '#1F2C3A';
    ctx.fill();

    // Raised top cap
    roundRect(ctx, 3, 3, s - 6, s - 14, 5);
    const grad = ctx.createLinearGradient(0, 3, 0, s - 10);
    grad.addColorStop(0, '#364A5E');
    grad.addColorStop(1, '#273747');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = '#47607A';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Industrial diagonal hatch bar on cap
    ctx.fillStyle = '#1D2936';
    roundRect(ctx, 12, 18, s - 24, 10, 3);
    ctx.fill();
  });

  // 3. Mud tile (high energy cost = 3)
  makeCanvas(scene, 'tile_mud', (ctx, s) => {
    ctx.fillStyle = '#2B2118';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#5C4024';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, s - 2, s - 2);

    // Viscous amber mire pools
    ctx.fillStyle = '#4A331C';
    ctx.beginPath();
    ctx.ellipse(32, 34, 22, 16, -0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#9C6B30';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(26, 30, 8, 0.2, Math.PI * 1.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(40, 38, 7, Math.PI * 0.8, Math.PI * 1.9);
    ctx.stroke();
  });

  // 4. Start pad
  makeCanvas(scene, 'entity_start', (ctx) => {
    ctx.strokeStyle = '#38B2AC';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(32, 32, 21, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(56, 178, 172, 0.16)';
    ctx.beginPath();
    ctx.arc(32, 32, 17, 0, Math.PI * 2);
    ctx.fill();
  });

  // 5. Goal Active & Goal Locked
  makeCanvas(scene, 'entity_goal_active', (ctx) => {
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 25);
    grad.addColorStop(0, '#A7F3D0');
    grad.addColorStop(0.45, '#10B981');
    grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(32, 32, 25, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(32, 32, 19, 0, Math.PI * 2);
    ctx.stroke();

    // Inner star/diamond
    ctx.fillStyle = '#ECFDF5';
    ctx.beginPath();
    ctx.moveTo(32, 19);
    ctx.lineTo(41, 32);
    ctx.lineTo(32, 45);
    ctx.lineTo(23, 32);
    ctx.closePath();
    ctx.fill();
  });

  makeCanvas(scene, 'entity_goal_locked', (ctx) => {
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(32, 32, 19, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(100, 116, 139, 0.2)';
    ctx.beginPath();
    ctx.arc(32, 32, 14, 0, Math.PI * 2);
    ctx.fill();

    // Lock shackle icon
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(32, 28, 5, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#94A3B8';
    roundRect(ctx, 25, 28, 14, 11, 2);
    ctx.fill();
  });

  // 6. Data Crystal
  makeCanvas(scene, 'entity_crystal', (ctx) => {
    // Glow
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 22);
    g.addColorStop(0, 'rgba(79, 209, 197, 0.45)');
    g.addColorStop(1, 'rgba(79, 209, 197, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(32, 32, 22, 0, Math.PI * 2);
    ctx.fill();

    // Faceted crystal polygon
    ctx.fillStyle = '#38B2AC';
    ctx.beginPath();
    ctx.moveTo(32, 11);
    ctx.lineTo(47, 27);
    ctx.lineTo(39, 51);
    ctx.lineTo(25, 51);
    ctx.lineTo(17, 27);
    ctx.closePath();
    ctx.fill();

    // Left bright facet
    ctx.fillStyle = '#81E6D9';
    ctx.beginPath();
    ctx.moveTo(32, 11);
    ctx.lineTo(32, 51);
    ctx.lineTo(25, 51);
    ctx.lineTo(17, 27);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#E6FFFA';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(32, 11);
    ctx.lineTo(47, 27);
    ctx.lineTo(39, 51);
    ctx.lineTo(25, 51);
    ctx.lineTo(17, 27);
    ctx.closePath();
    ctx.stroke();
  });

  // 7. Keys (amber & cyan)
  const drawKey = (
    ctx: CanvasRenderingContext2D,
    primary: string,
    highlight: string
  ) => {
    ctx.save();
    ctx.translate(32, 32);
    ctx.rotate(-Math.PI / 4);

    ctx.fillStyle = primary;
    ctx.strokeStyle = highlight;
    ctx.lineWidth = 2;

    // Bow ring
    ctx.beginPath();
    ctx.arc(-10, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#18232E';
    ctx.beginPath();
    ctx.arc(-10, 0, 4, 0, Math.PI * 2);
    ctx.fill();

    // Blade + teeth
    ctx.fillStyle = primary;
    roundRect(ctx, -1, -3, 21, 6, 2);
    ctx.fill();
    ctx.fillRect(10, 3, 4, 6);
    ctx.fillRect(16, 3, 4, 8);
    ctx.restore();
  };

  makeCanvas(scene, 'entity_key_amber', (ctx) =>
    drawKey(ctx, '#F59E0B', '#FDE68A')
  );
  makeCanvas(scene, 'entity_key_cyan', (ctx) =>
    drawKey(ctx, '#06B6D4', '#A5F3FC')
  );

  // 8. Doors (amber, cyan, unlocked)
  const drawDoor = (
    ctx: CanvasRenderingContext2D,
    color: string,
    border: string
  ) => {
    roundRect(ctx, 5, 6, 54, 52, 6);
    ctx.fillStyle = '#1F2937';
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Blast door panels
    ctx.fillStyle = color;
    roundRect(ctx, 10, 12, 20, 40, 3);
    ctx.fill();
    roundRect(ctx, 34, 12, 20, 40, 3);
    ctx.fill();

    // Keyhole emblem in center
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(32, 30, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = border;
    ctx.beginPath();
    ctx.arc(32, 28, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(30.5, 29, 3, 6);
  };

  makeCanvas(scene, 'entity_door_amber', (ctx) =>
    drawDoor(ctx, '#D97706', '#FCD34D')
  );
  makeCanvas(scene, 'entity_door_cyan', (ctx) =>
    drawDoor(ctx, '#0891B2', '#67E8F9')
  );
  makeCanvas(scene, 'entity_door_open', (ctx) => {
    ctx.fillStyle = '#334155';
    roundRect(ctx, 4, 8, 8, 48, 3);
    ctx.fill();
    roundRect(ctx, 52, 8, 8, 48, 3);
    ctx.fill();
  });

  // 9. Toggle Switch
  const drawSwitch = (ctx: CanvasRenderingContext2D, isOn: boolean) => {
    roundRect(ctx, 12, 14, 40, 36, 8);
    ctx.fillStyle = '#1E293B';
    ctx.fill();
    ctx.strokeStyle = isOn ? '#34D399' : '#F87171';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    roundRect(ctx, 18, 22, 28, 20, 10);
    ctx.fillStyle = isOn ? '#065F46' : '#7F1D1D';
    ctx.fill();

    ctx.fillStyle = isOn ? '#34D399' : '#FCA5A5';
    ctx.beginPath();
    ctx.arc(isOn ? 36 : 28, 32, 7, 0, Math.PI * 2);
    ctx.fill();
  };
  makeCanvas(scene, 'entity_switch_off', (ctx) => drawSwitch(ctx, false));
  makeCanvas(scene, 'entity_switch_on', (ctx) => drawSwitch(ctx, true));

  // 10. Laser Barrier
  makeCanvas(scene, 'entity_laser_closed', (ctx) => {
    // Side emitters
    ctx.fillStyle = '#334155';
    roundRect(ctx, 3, 20, 10, 24, 3);
    ctx.fill();
    roundRect(ctx, 51, 20, 10, 24, 3);
    ctx.fill();

    // Glowing red beams
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(13, 32);
    ctx.lineTo(51, 32);
    ctx.stroke();

    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 4;
    for (const y of [25, 32, 39]) {
      ctx.beginPath();
      ctx.moveTo(13, y);
      ctx.lineTo(51, y);
      ctx.stroke();
    }

    ctx.strokeStyle = '#FEE2E2';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(13, 32);
    ctx.lineTo(51, 32);
    ctx.stroke();
  });

  makeCanvas(scene, 'entity_laser_open', (ctx) => {
    ctx.fillStyle = '#334155';
    roundRect(ctx, 3, 20, 9, 24, 3);
    ctx.fill();
    roundRect(ctx, 52, 20, 9, 24, 3);
    ctx.fill();

    ctx.fillStyle = '#10B981';
    ctx.beginPath();
    ctx.arc(8, 32, 2.5, 0, Math.PI * 2);
    ctx.arc(56, 32, 2.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // 11. Quantum Portal
  makeCanvas(scene, 'entity_portal', (ctx) => {
    const grad = ctx.createRadialGradient(32, 32, 3, 32, 32, 24);
    grad.addColorStop(0, '#FEF3C7');
    grad.addColorStop(0.5, '#38BDF8');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(32, 32, 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(32, 32, 19, 11, 0.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#7DD3FC';
    ctx.beginPath();
    ctx.ellipse(32, 32, 19, 11, -0.5, 0, Math.PI * 2);
    ctx.stroke();
  });

  // 12. Beacon base
  const drawBeacon = (ctx: CanvasRenderingContext2D, active: boolean) => {
    ctx.fillStyle = active ? 'rgba(16, 185, 129, 0.24)' : 'rgba(245, 158, 11, 0.22)';
    ctx.beginPath();
    ctx.arc(32, 32, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = active ? '#34D399' : '#FBBF24';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI / 3) * i - Math.PI / 6;
      const px = 32 + 17 * Math.cos(ang);
      const py = 32 + 17 * Math.sin(ang);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#0F172A';
    ctx.fill();
    ctx.stroke();
  };
  makeCanvas(scene, 'entity_beacon_idle', (ctx) => drawBeacon(ctx, false));
  makeCanvas(scene, 'entity_beacon_done', (ctx) => drawBeacon(ctx, true));

  // 13. Energy Pod
  makeCanvas(scene, 'entity_energy_pod', (ctx) => {
    roundRect(ctx, 18, 14, 28, 38, 6);
    ctx.fillStyle = '#065F46';
    ctx.fill();
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#A7F3D0';
    ctx.fillRect(26, 9, 12, 5);

    // Lightning bolt
    ctx.fillStyle = '#FDE68A';
    ctx.beginPath();
    ctx.moveTo(34, 20);
    ctx.lineTo(25, 34);
    ctx.lineTo(32, 34);
    ctx.lineTo(29, 46);
    ctx.lineTo(39, 31);
    ctx.lineTo(32, 31);
    ctx.closePath();
    ctx.fill();
  });

  // 14. BlockBot Robot Character (facing East = 0 radians default in Phaser!)
  makeCanvas(scene, 'robot_bot', (ctx) => {
    // Directional headlight cone pointing East (+X)
    const beam = ctx.createLinearGradient(34, 32, 62, 32);
    beam.addColorStop(0, 'rgba(79, 209, 197, 0.48)');
    beam.addColorStop(1, 'rgba(79, 209, 197, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(36, 32);
    ctx.lineTo(62, 16);
    ctx.lineTo(62, 48);
    ctx.closePath();
    ctx.fill();

    // Treads top & bottom
    ctx.fillStyle = '#0F172A';
    roundRect(ctx, 14, 10, 34, 8, 3);
    ctx.fill();
    roundRect(ctx, 14, 46, 34, 8, 3);
    ctx.fill();

    // Main rover body
    roundRect(ctx, 12, 15, 38, 34, 10);
    const bodyGrad = ctx.createLinearGradient(12, 15, 50, 49);
    bodyGrad.addColorStop(0, '#F6AD55');
    bodyGrad.addColorStop(1, '#DD6B20');
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.strokeStyle = '#FEEBC8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Front visor facing East (+X)
    roundRect(ctx, 32, 20, 14, 24, 5);
    ctx.fillStyle = '#0F172A';
    ctx.fill();

    // Glowing cyan eyes inside visor
    ctx.fillStyle = '#4FD1C5';
    ctx.beginPath();
    ctx.arc(40, 26, 3, 0, Math.PI * 2);
    ctx.arc(40, 38, 3, 0, Math.PI * 2);
    ctx.fill();

    // Crisp directional nose chevron pointing East
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(56, 32);
    ctx.lineTo(48, 25);
    ctx.lineTo(48, 39);
    ctx.closePath();
    ctx.fill();
  });
}
