'use client';
import { useRef, useEffect } from 'react';
import { useTheme } from '../lib/theme';

function palette(dark: boolean) {
  const silver = dark
    ? [
        '0a0d1b',
        '404765',
        'a9b9d6',
        'ffffff',
        '95a9e4',
        '232b4c',
        '0b0c13',
        '212841',
        '93b0e6',
        'f7f9ff',
        '8394b0',
        '101424',
        '0b0d12',
      ]
    : [
        '97a9cf',
        'c1cdec',
        'f8fbff',
        'ffffff',
        '8ba1cb',
        '303e60',
        '101728',
        'a2b2cd',
        'f6f8ff',
        'ffffff',
        'c2d5ee',
        '647aa8',
        '99a9d6',
      ];
  const blue = dark
    ? [
        '0e1230',
        '15175e',
        '2c53d3',
        '85c2ff',
        'f7fcff',
        '6a9bff',
        '193de3',
        '0a176e',
        '040725',
        '09144b',
        '2457ea',
        '9ac8ff',
        '313c98',
        '0e1230',
      ]
    : [
        '2b48ad',
        '0b186c',
        '0e1962',
        '2844e7',
        '72acff',
        'e7f7ff',
        'a5caff',
        '3966fc',
        '0e25aa',
        '071340',
        '162781',
        '607cff',
        '263ba0',
        '2b48ad',
      ];
  const ice = dark
    ? [
        '080d1f',
        '142047',
        '3271fc',
        'e3f4ff',
        '627cba',
        '293461',
        '080e26',
        '06091c',
        '161a2f',
        '282e5c',
        '8089d4',
        'c3d9ff',
        '06091c',
      ]
    : [
        'cadbff',
        'a3bdfb',
        'd6e7fd',
        'ffffff',
        '94acdf',
        '435ea1',
        'a2befd',
        'f0f6ff',
        'ffffff',
        'dce5ff',
        '8e9ffc',
        '677fb9',
        'cadbff',
      ];
  return [ice, silver, blue].map((p) => {
    const gradient = p.map((hex) =>
      [0, 2, 4].map((i) => parseInt(hex.substr(i, 2), 16)),
    );
    const map = new Float32Array(4096 * 3);
    for (let n = 0; n < 4096; n++) {
      const j = (n * (gradient.length - 1)) / 4096,
        i = Math.floor(j),
        f = j - i;
      for (let c = 0; c < 3; c++)
        map[n * 3 + c] = gradient[i][c] * (1 - f) + gradient[i + 1][c] * f;
    }
    return map;
  });
}

const { sin, cos, PI, abs, min, max, floor } = Math;
function surface(x: number, k: number, twist: number, step: number) {
  const a = 2 * PI * x;
  const i = k - 1;
  const t = a * 0.8 - 0.14 + i * 2.0944 + twist * 0.38 + step * 0.61;
  const yc = 0.796 + 0.38 * cos(t) + 0.052 * sin(0.98 * a - 1.27);
  const zc = 0.73 * sin(t);
  const theta = 0.82 * a + i * 0.81 - 1.14 + twist * 0.27 + step * 0.59;
  const w = 0.32 + 0.006 * cos(a * 1.2 + i * 2.1);
  const bend = 0.34 * cos(0.56 * a + 1.1 + i);
  return [
    yc,
    zc,
    w * cos(theta),
    w * sin(theta),
    -w * sin(theta) * bend,
    w * cos(theta) * bend,
  ];
}

// Project the three curved strips by column. The depth buffer resolves crossings.
// The reflection lookup is shared by all pixels of the same material.
function renderer(
  targetCanvas: HTMLCanvasElement,
  night: boolean,
  small: boolean,
) {
  const material = palette(night);
  let imageData: ImageData | undefined,
    zbuf = new Float32Array();
  return function paint(eta: number, phase: number, frame: boolean) {
    const box = targetCanvas.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return;
    const scale = Math.min(
      small ? 1.5 : 2,
      (small ? 1080 : frame ? 700 : 1890) / box.width,
      960 / box.height,
    );
    const W = Math.round(box.width * scale),
      H = Math.round(box.height * scale);
    if (targetCanvas.width !== W || targetCanvas.height !== H) {
      targetCanvas.width = W;
      targetCanvas.height = H;
    }
    const cx = targetCanvas.getContext('2d');
    if (!cx) return;
    if (!imageData || imageData.width !== W || imageData.height !== H) {
      imageData = cx.createImageData(W, H);
      zbuf = new Float32Array(W * H);
    } else imageData.data.fill(0);
    zbuf.fill(-10);
    const pixels = imageData.data;
    const zoom = small ? min(0.88, (W / H) * 0.56) : min(1, (W / H) * 0.45);
    const cuts = frame ? 24 : 48,
      pitch = 2 / cuts;
    for (let k = 0; k < 3; k++) {
      const lut = material[k];
      let next = surface(0.5 - 0.5 * zoom, k, eta, small ? -0.6 : phase);
      for (let col = 0; col < W; col++) {
        const x = (col / W - 0.5) * zoom + 0.5,
          s = next;
        next = surface(x + zoom / W, k, eta, small ? -0.6 : phase);
        const gx = H / zoom;
        const d0 = (next[0] - s[0]) * gx,
          d1 = (next[1] - s[1]) * gx;
        const d2 = (next[2] - s[2]) * gx,
          d3 = (next[3] - s[3]) * gx;
        const d4 = (next[4] - s[4]) * gx,
          d5 = (next[5] - s[5]) * gx;
        let y = (s[0] - s[2] + s[4]) * H;
        for (let cut = 0; cut < cuts; cut++) {
          const u0 = -1 + cut * pitch,
            u1 = u0 + pitch,
            yy = (s[0] + u1 * (s[2] + u1 * s[4])) * H;
          const begin = max(0, Math.ceil(min(yy, y))),
            end = min(H, Math.ceil(max(yy, y)));
          const start = y;
          y = yy;
          if (begin >= end) continue;
          const inv = pitch / (yy - start);
          for (let row = begin; row < end; row++) {
            const u = u0 + (row - start) * inv,
              z = s[1] + u * (s[3] + u * s[5]);
            const offset = col + row * W;
            if (z <= zbuf[offset]) continue;
            zbuf[offset] = z;
            const uy = s[2] + 2 * u * s[4],
              uz = s[3] + 2 * u * s[5];
            const nx =
                (d0 + u * (d2 + u * d4)) * uz - (d1 + u * (d3 + u * d5)) * uy,
              ny = -uz,
              nz = uy;
            const factor = (2 * nz) / (nx * nx + ny * ny + nz * nz);
            const rx = nx * factor,
              ry = ny * factor,
              rz = nz * factor - 1;
            const f = 1 - abs(u),
              edge = max(0, 1 - f * 29),
              lip = max(0, 1 - f * 96);
            const ref =
              0.5 +
              0.26 * ry -
              0.22 * rx +
              0.19 * rz +
              0.112 * u +
              0.034 * z +
              edge * edge * 0.47 +
              0.045 * eta;
            const at = (floor(ref * 4096) & 4095) * 3;
            let groove = 0;
            {
              const band = (u + 1) * (k === 1 ? 41 : 20);
              const b = band - floor(band);
              const aa = min(1, (abs(uy) * box.height) / (k === 1 ? 285 : 92));
              groove =
                (max(0, 1 - abs(b - 0.12) * 5.7) * 43 -
                  max(0, 1 - abs(b - 0.37) * 4.6) * 26) *
                aa *
                (small ? 0.6 : 1);
            }
            const dot = max(0, 0.46 * rx - 0.63 * ry + 0.625 * rz);
            const hit = dot * dot * dot * dot;
            const shine =
              hit * hit * hit * hit * 120 + groove + lip * 135 - edge * 32;
            const darken = (0.94 + z * 0.135) * (1 - 0.11 * abs(u));
            const h = offset * 4;
            pixels[h] = lut[at] * darken + shine;
            pixels[h + 1] = lut[at + 1] * darken + shine;
            pixels[h + 2] = lut[at + 2] * darken + shine;
            pixels[h + 3] = 255;
          }
        }
      }
    }
    cx.putImageData(imageData, 0, 0);
    if (!small && !targetCanvas.dataset.ready)
      targetCanvas.dataset.ready = 'true';
  };
}

export function Ribbons({
  compact = false,
  phase = 0,
}: {
  compact?: boolean;
  phase?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { resolved } = useTheme();
  const move = useRef<(v: number) => void>(() => {});
  useEffect(() => {
    const el = canvas.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const paint = renderer(el, resolved === 'dark', compact);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let angle = 0,
      target = 0,
      step = 0,
      next = 0,
      frame = 0;
    function schedule() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function draw() {
      frame = 0;
      angle += (target - angle) * 0.22;
      step += (next - step) * 0.17;
      const moving =
        !reduced.matches &&
        (Math.abs(target - angle) > 0.004 || Math.abs(next - step) > 0.005);
      if (!moving) {
        angle = target;
        step = next;
      }
      paint(angle, step, moving);
      if (moving) schedule();
    }
    function track(e: PointerEvent) {
      if (reduced.matches) return;
      const r = el!.getBoundingClientRect();
      target =
        ((e.clientX - r.left) / r.width - 0.5) * 1.25 +
        ((e.clientY - r.top) / r.height - 0.5) * 0.48;
      schedule();
    }
    function leave() {
      target = 0;
      schedule();
    }
    move.current = (v) => {
      next = v;
      schedule();
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    if (!compact) {
      el.addEventListener('pointermove', track);
      el.addEventListener('pointerleave', leave);
    }
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', track);
      el.removeEventListener('pointerleave', leave);
    };
  }, [compact, resolved]);
  useEffect(() => move.current(phase), [phase, resolved, compact]);
  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      className={compact ? 'pf-wave-mini' : 'pf-wave'}
    />
  );
}
