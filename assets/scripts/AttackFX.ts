import { Color, Graphics, Node, Rect, Size, Sprite, SpriteFrame, UITransform, Vec2 } from 'cc';
import { clamp, FIRE_DISTANCE, HEIGHT, PLAYER_X, SHOT_RADIUS, WIDTH } from './Flight';
import type { Flight, Projectile } from './Flight';

const PLAYER = PLAYER_X - WIDTH / 2;
const SEAL = 3, GLOW = 4, FLASH = 5, RING = 6, RAYS = 7;
const ELEMENTS = {
  ember: { tile: 0, color: '#FF4726', light: '#FFE186', shade: '#8C1C31' },
  frost: { tile: 1, color: '#0DADFF', light: '#CBFFFF', shade: '#173982' },
  aim: { tile: 2, color: '#CC55FF', light: '#FFDDFF', shade: '#552374' },
};
type Element = typeof ELEMENTS.ember;
const rgba = (hex: string, alpha = 255) => {
  const c = new Color().fromHEX(hex);
  c.a = Math.round(clamp(alpha, 0, 255));
  return c;
};

/** All animation samples simulation time, including pause, slow frames and checkpoint rewind. */
export class AttackFX {
  private readonly frames: SpriteFrame[] = [];
  private readonly pool: Sprite[] = [];
  private used = 0;

  constructor(private readonly g: Graphics, atlas: SpriteFrame) {
    for (let i = 0; i < 8; i++) {
      const frame = new SpriteFrame();
      frame.reset({ texture: atlas.texture, rect: new Rect(i % 4 * 128, Math.floor(i / 4) * 128, 128, 128),
        originalSize: new Size(128, 128), offset: new Vec2() });
      frame.packable = false;
      this.frames.push(frame);
    }
    // Two simultaneous emitters and two projectiles. Sprites share a single texture.
    for (let i = 0; i < 20; i++) {
      const node = new Node('Attack FX ' + i);
      node.layer = g.node.layer;
      g.node.addChild(node);
      node.addComponent(UITransform).setContentSize(128, 128);
      const sprite = node.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.trim = false;
      this.pool.push(sprite);
      node.active = false;
    }
  }

  dispose() {
    for (const frame of this.frames) frame.destroy();
  }

  private stamp(tile: number, x: number, y: number, size: number, angle = 0, alpha = 255, tint = '#FFFFFF') {
    if (size <= 0 || alpha <= 0) return;
    const sprite = this.pool[this.used++];
    sprite.spriteFrame = this.frames[tile];
    sprite.color = rgba(tint, alpha);
    sprite.node.setPosition(x, y);
    sprite.node.setScale(size / 128, size / 128, 1);
    sprite.node.angle = angle;
    sprite.node.active = true;
  }

  private star(x: number, y: number, r: number) {
    const g = this.g;
    g.moveTo(x - r, y); g.lineTo(x - r * .24, y + r * .25);
    g.lineTo(x, y + r * 1.35); g.lineTo(x + r * .24, y + r * .25);
    g.lineTo(x + r, y); g.lineTo(x + r * .24, y - r * .25);
    g.lineTo(x, y - r * 1.35); g.lineTo(x - r * .24, y - r * .25);
    g.close();
  }

  private line(x: number, y: number, target: number, time: number, locked: boolean, e: Element) {
    const g = this.g;
    const length = Math.hypot(x - PLAYER, y - target);
    const dx = (x - PLAYER) / length, dy = (y - target) / length;
    const r = locked ? 24 : 31 + 2 * Math.sin(time * 15);
    const flow = (time * (locked ? 74 : 40)) % 18;
    for (const shadow of [true, false]) {
      g.strokeColor = rgba(shadow ? e.shade : e.color, locked ? 250 : 205);
      g.lineWidth = shadow ? 5 : 2.8;
      for (let a = 38 - flow; a < length - 25; a += 18) {
        const b = Math.min(length - 24, a + (locked ? 12 : 7));
        g.moveTo(PLAYER + dx * a, target + dy * a);
        g.lineTo(PLAYER + dx * b, target + dy * b);
      }
      // Open sights extend beyond the character, keeping the face and lane readable.
      for (const sign of [-1, 1]) {
        const u = PLAYER + sign * r;
        g.moveTo(u - sign * 4, target - 13); g.lineTo(u, target - 8);
        g.lineTo(u, target + 8); g.lineTo(u - sign * 4, target + 13);
        g.moveTo(u + sign * 3, target); g.lineTo(u + sign * 11, target);
      }
      g.stroke();
    }
    if (locked) {
      g.fillColor = rgba(e.light);
      for (let d = 88 - flow * 3; d < length - 27; d += 54) this.star(PLAYER + dx*d, target + dy*d, 3.5);
      g.fill();
    }
  }

  private guide(y: number, direction: number, time: number) {
    const g = this.g;
    const x = PLAYER + 73;
    const pulse = Math.sin(time * 12);
    g.fillColor = rgba('#103D49', 222);
    g.circle(x, y, 14); g.fill();
    g.lineWidth = 1.3; g.strokeColor = rgba('#F9E3A6');
    g.circle(x, y, 14); g.stroke();
    g.lineWidth = 2.6; g.strokeColor = rgba('#93FFE1');
    for (const sign of [-1, 1]) {
      const d = direction || sign;
      const cy = y + (direction ? 3 * sign + direction * pulse * 2 : -sign * (6 - pulse));
      g.moveTo(x - 6, cy - 2 * d); g.lineTo(x, cy + 2 * d); g.lineTo(x + 6, cy - 2 * d);
    }
    g.stroke();
  }

  private burst(x: number, y: number, e: Element, t: number, impact: boolean) {
    if (t >= 1) return;
    const progress = 1 - (1 - t) ** 3, fade = 1 - t;
    const radius = impact ? 83 : 54;
    this.stamp(GLOW, x, y, radius * 2, 0, 245 * fade, e.color);
    this.stamp(RING, x, y, 32 + radius * 1.65 * progress, 100 * t, 235 * fade, e.light);
    this.stamp(RAYS, x, y, radius * (1.2 + progress), 25 * t, 255 * fade * fade);
    this.stamp(FLASH, x, y, radius * 1.9 * fade, 0, 255 * fade);
    const g = this.g;
    g.fillColor = rgba(e.light, fade * 255);
    for (let i = 0; i < (impact ? 17 : 9); i++) {
      const a = i * 2.4 + t * .25;
      const d = (12 + progress * radius) * (.52 + i * .41 % .5);
      this.star(x + d * Math.cos(a), y + d * Math.sin(a) - 13*t*t, fade * (3 + i % 4));
    }
    g.fill();
  }

  private projectile(shot: Projectile) {
    const e = ELEMENTS[shot.kind], g = this.g;
    const x = shot.x - WIDTH / 2, y = HEIGHT / 2 - shot.y;
    const speed = Math.hypot(shot.vx, shot.vy);
    const dx = -shot.vx / speed, dy = shot.vy / speed;
    const length = Math.min(shot.age * speed, 72);
    const t = shot.age;
    // A tapered ribbon follows the velocity. Only the orb's 28-texel core deals damage.
    if (length > 1) {
      for (let j = 0; j < 3; j++) {
        const width = [12, 7, 3][j];
        g.fillColor = rgba([e.shade, e.color, e.light][j], [90, 215, 245][j]);
        for (let k = 0; k <= 24; k++) {
          const u = k <= 12 ? k / 12 : 2 - k / 12;
          const side = k <= 12 ? 1 : -1;
          const ripple = Math.sin(u * 8 - t * 24 + j) * u * (shot.kind === 'frost' ? 2 : 5);
          const w = side * width * (1 - u) + ripple;
          const d = u * length;
          const a = x + dx * d - dy * w, b = y + dy * d + dx * w;
          if (k === 0) g.moveTo(a, b); else g.lineTo(a, b);
        }
        g.close(); g.fill();
      }
      g.fillColor = rgba(e.light);
      for (let i = 0; i < 11; i++) {
        const u = (i * .43 + t * 3) % 1, d = u * length;
        const w = Math.sin(i * 21 - t * 9) * (7 + 9 * u);
        this.star(x + dx*d - dy*w, y + dy*d + dx*w, (1 - u) * 3.4);
      }
      g.fill();
    }
    this.stamp(GLOW, x, y, 83, 0, 230, e.color);
    this.stamp(e.tile, x, y, SHOT_RADIUS * 128 / 28, t * (e.tile === 0 ? 480 : -180));
  }

  draw(f: Flight, width: number) {
    const g = this.g, wave = f.wave;
    g.node.active = !!wave;
    if (!wave) return;
    const previous = this.used;
    this.used = 0;
    g.clear();
    const source = PLAYER + wave.sourceDistance - f.distance, edge = width / 2 - 28;
    const time = f.elapsed, fired = wave.phase === 'fired';
    const age = time - (wave.firedAt ?? time);
    const charge = clamp(1 - (source - PLAYER - FIRE_DISTANCE) / 145, 0, 1);
    for (let i = 0; i < wave.shots.length; i++) {
      const ray = wave.shots[i];
      const e = ELEMENTS[wave.kind === 'split' ? i ? 'ember' : 'frost' : wave.kind];
      const x = Math.min(edge, source), y = HEIGHT / 2 - ray.originY;
      if (!fired) {
        this.line(x, y, HEIGHT / 2 - ray.targetY, time, wave.phase === 'locked', e);
        g.fillColor = rgba(e.light);
        for (let k = 0; k < 8; k++) {
          const u = (time * 1.9 + k / 8) % 1;
          const a = k * 2.4 + time * 4, d = 42 - 30*u;
          this.star(x + d*Math.cos(a), y + d*Math.sin(a), 3 * Math.sin(u * Math.PI));
        }
        g.fill();
      }
      const opacity = fired ? Math.max(0, 1 - age * 2.8) : 1;
      const size = 39 + 16 * charge + (fired ? 10 * (1 - opacity) : 2 * Math.sin(time * 18));
      this.stamp(GLOW, x, y, size * 2, 0, 230*opacity, e.color);
      this.stamp(SEAL, x, y, size, time * 105, opacity * 255);
      if (fired) this.burst(x, y, e, age / .31, false);
      else {
        this.stamp(e.tile, x, y, size * .82, -time * 240);
        this.stamp(FLASH, x, y, charge * 71, time * 120, 220 * charge);
      }
    }
    if (!fired) {
      const target = HEIGHT / 2 - wave.shots[0].targetY;
      if (wave.kind === 'split') this.guide(target - 60, 0, time);
      if (wave.kind === 'ember') this.guide(target + 52, 1, time);
      if (wave.kind === 'frost') this.guide(target - 52, -1, time);
    }
    for (const shot of f.projectiles) {
      if (f.lastHit?.shot === shot) {
        this.burst(shot.x - WIDTH / 2, HEIGHT / 2 - shot.y, ELEMENTS[shot.kind], f.deathTime / .42, true);
      } else this.projectile(shot);
    }
    for (let i = this.used; i < previous; i++) this.pool[i].node.active = false;
  }
}
