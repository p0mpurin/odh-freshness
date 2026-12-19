// SPDX-FileCopyrightText: 2026 The odh-freshness contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import barkPicture from "./bark.webp";
import barkMesh from "./bark.bin?url";

// Draws the old tree. The wood was sculpted and lit in Blender, see
// art/tree.py. It is decoration. The leaves grow here: every spray of leaves
// is one record.

type Vec = [number, number, number];
type Place = [number, number, number, number, number, number];
export type Wood = {
  low: Vec;
  high: Vec;
  corners: number;
  indices: number;
  // Where leaves can grow, and in which direction. Early ones are far apart.
  boughs: Place[];
  skin: Place[];
  body: ArrayBuffer;
  start: number;
  picture: ImageBitmap;
};
export type Spray = { at: Vec; spread: number };
export type Leaves = {
  data: Float32Array<ArrayBuffer>;
  count: number;
  sprays: Spray[];
};
const stride = 13;

let wood: Promise<Wood> | undefined;
export function loadWood() {
  return (wood ??= (async () => {
    const [body, picture] = await Promise.all([
      fetch(barkMesh).then((r) => {
        if (!r.ok) throw new Error("tree " + r.status);
        return r.arrayBuffer();
      }),
      fetch(barkPicture)
        .then((r) => r.blob())
        .then((b) => createImageBitmap(b)),
    ]);
    const size = new DataView(body).getUint32(0, true);
    const head = JSON.parse(
      new TextDecoder().decode(new Uint8Array(body, 4, size)),
    );
    return { ...head, body, start: 4 + size, picture };
  })());
}

function random(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const unit = (v: Vec): Vec => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const plus = (a: Vec, b: Vec, t = 1): Vec => [
  a[0] + b[0] * t,
  a[1] + b[1] * t,
  a[2] + b[2] * t,
];

// grow gives every record a place on the tree. Records with a problem get the
// places that face the reader.
export function grow(
  wood: Wood,
  sizes: number[],
  troubled: boolean[],
  fine = 1,
): Leaves {
  const next = random(31);
  const swing = () => next() * 2 - 1;
  const total = sizes.length;
  const places: Place[] = [];
  let b = 0,
    s = 0;
  while (places.length < total) {
    const onBark = places.length % 5 === 3;
    const from = onBark ? wood.skin : wood.boughs;
    const p = from[(onBark ? s++ : b++) % from.length];
    places.push(p);
  }
  // Nearest first.
  places.sort((p, q) => q[2] + q[5] * 0.15 - p[2] - p[5] * 0.15);
  const front = troubled.filter(Boolean).length;
  const step = front ? Math.max(1, (total * 0.72) / front) : 1;
  const taken = new Set<number>();
  for (let i = 0; i < front; i++)
    taken.add(Math.min(total - 1, Math.floor(i * step)));
  for (let i = 0; taken.size < front; i++) taken.add(i);
  const near = [...taken],
    rest = places.map((_, i) => i).filter((i) => !taken.has(i));
  const high = Math.max(1, ...sizes.map((x) => Math.log1p(x)));

  const data: number[] = [];
  const blade = (
    at: Vec,
    way: Vec,
    side: Vec,
    loose: number,
    spray: number,
    kind: number,
  ) => data.push(...at, ...way, ...side, loose, next(), spray, kind);

  let f = 0,
    r = 0;
  const sprays = sizes.map((size, i): Spray => {
    const p = places[troubled[i] ? near[f++] : rest[r++]];
    const root: Vec = [p[0], p[1], p[2]];
    const spread = 0.175 + 0.105 * (Math.log1p(size) / high);
    const out = unit([p[3] * 0.8 + p[0] * 0.35, 0.28, p[5] * 0.8 + p[2] * 0.3]);
    const twigs = Math.round((7 + next() * 3) * fine);
    for (let k = 0; k < twigs; k++) {
      let way = unit([
        out[0] + swing() * 0.95,
        out[1] + swing() * 0.62,
        out[2] + swing() * 0.95,
      ]);
      const long = spread * (0.75 + next() * 0.75);
      const parts = 5;
      let at = root;
      for (let j = 0; j < parts; j++) {
        const t = j / parts;
        const move: Vec = [
          (way[0] * long) / parts,
          (way[1] * long) / parts,
          (way[2] * long) / parts,
        ];
        const flat = unit(cross(way, [0.05, 1, 0.1]));
        blade(
          at,
          [move[0] * 1.3, move[1] * 1.3, move[2] * 1.3],
          [flat[0] * 0.0028, flat[1] * 0.0028, flat[2] * 0.0028],
          t * 0.6,
          i,
          1,
        );
        at = plus(at, move);
        way = unit([
          way[0] + swing() * 0.2,
          way[1] - 0.09,
          way[2] + swing() * 0.2,
        ]);
        if (j === 0) continue;
        // Side twigs lie flat, like a fern, with leaves in pairs.
        for (const hand of [-1, 1]) {
          const reach = long * (0.62 - 0.35 * t) * (0.7 + next() * 0.6);
          const aim = unit([
            way[0] * 0.75 + flat[0] * hand,
            way[1] * 0.75 + flat[1] * hand + swing() * 0.28,
            way[2] * 0.75 + flat[2] * hand,
          ]);
          blade(
            at,
            [aim[0] * reach, aim[1] * reach, aim[2] * reach],
            [0, 0.0016, 0],
            0.4 + t * 0.6,
            i,
            1,
          );
          const pairs = Math.max(2, Math.round(reach / 0.0165));
          const across = unit(cross(aim, [swing() * 0.5, 1, swing() * 0.5]));
          for (let m = 1; m <= pairs; m++) {
            const u = m / pairs;
            const spot = plus(at, aim, reach * u);
            for (const turn of m === pairs ? [0] : [-1, 1]) {
              const length = (0.031 + next() * 0.021) * (1.12 - 0.4 * u);
              const dir = unit([
                aim[0] * 0.7 + across[0] * turn + swing() * 0.22,
                aim[1] * 0.7 + across[1] * turn - 0.2 + swing() * 0.3,
                aim[2] * 0.7 + across[2] * turn + swing() * 0.22,
              ]);
              const wide = unit(
                cross(dir, [swing() * 0.7, 1, swing() * 0.7 + 0.35]),
              );
              const w = length * 0.27;
              blade(
                spot,
                [dir[0] * length, dir[1] * length, dir[2] * length],
                [wide[0] * w, wide[1] * w, wide[2] * w],
                0.5 + 0.5 * (t + u * 0.3),
                i,
                0,
              );
            }
          }
        }
      }
    }
    const at = plus(root, out, spread * 0.55);
    // These leaves come loose, but only while the record is urgent.
    for (let k = 0; k < 2; k++)
      blade(
        [at[0] + swing() * spread, at[1], at[2] + 0.12 + next() * 0.1],
        [0.032, 0.012, 0],
        [0, 0.004, 0.0085],
        1,
        i,
        2,
      );
    return { at, spread };
  });
  return {
    data: new Float32Array(data),
    count: data.length / stride,
    sprays,
  };
}

const camera = `#version 300 es
precision highp float;
uniform vec2 turn; uniform vec4 view; uniform float time, scan;
vec3 spin(vec3 p) {
  return vec3(p.x * turn.x - p.z * turn.y, p.y, p.x * turn.y + p.z * turn.x);
}
vec4 project(vec3 p) {
  float far = 6.2 - p.z;
  return vec4(p.x * view.x + view.z * far, (p.y - 1.15) * view.y + view.w * far, (far - 6.2) * 0.2 * far, far);
}`;
const woodVertex =
  camera +
  `
in vec3 at; in vec2 uv;
uniform vec3 low, high;
out vec2 spot; out vec3 world;
void main() {
  world = low + at * (high - low);
  spot = uv;
  gl_Position = project(spin(world));
}`;
const woodFragment = `#version 300 es
precision highp float;
uniform sampler2D bark; uniform float scan, dim;
in vec2 spot; in vec3 world;
out vec4 ink;
void main() {
  if (world.y > scan) discard;
  vec3 c = texture(bark, spot).rgb;
  // A little more contrast than the film gave.
  c = pow(c, vec3(1.12)) * 1.42;
  c *= smoothstep(-0.55, -0.12, world.y) * dim;
  c += exp(-(scan - world.y) * 34.0) * vec3(0.45, 1.0, 0.55);
  ink = vec4(c, 1.0);
}`;
const leafVertex =
  camera +
  `
in vec2 corner;
in vec3 at, way, side; in vec4 extra;
in vec4 tone, next;
uniform float blend, hot;
out vec3 paint;
void main() {
  float loose = extra.x, seed = extra.y, spray = extra.z, kind = extra.w;
  vec4 c = mix(tone, next, blend);
  vec3 a = at, w = way, s = side;
  float gust = 0.6 + 0.4 * sin(time * 0.37 + at.x * 1.3);
  float breeze = time * 1.5 + at.x * 3.1 + at.y * 2.0;
  a += loose * gust * vec3(sin(breeze), 0.45 * sin(breeze * 1.31 + 1.0), 0.6 * cos(breeze * 0.83)) * 0.0085;
  float size = smoothstep(0.02, 0.5, scan - at.y);
  if (kind < 0.5) {
    w += 0.22 * length(way) * gust * vec3(sin(breeze * 2.3 + seed * 6.3), cos(breeze * 2.9 + seed * 9.0), sin(breeze * 1.9 + seed * 4.0));
  } else if (kind > 1.5) {
    float t = fract(time * 0.055 + seed);
    float sway = time * 1.7 + seed * 40.0;
    a.y = mix(at.y, 0.05, t);
    a.x += 0.09 * sin(sway) + 0.25 * (seed - 0.5) * t;
    a.z += 0.06 * cos(sway * 0.8) + 0.25 * t;
    w = length(way) * vec3(cos(sway), 0.5 * sin(sway * 1.3), sin(sway));
    s = length(side) * normalize(vec3(-sin(sway), 0.8, cos(sway)));
    size *= c.a * smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.94, t);
  }
  vec3 p = a + (w * corner.y + s * corner.x) * size;
  vec3 n = normalize(cross(w, s) + 1e-5);
  vec3 sun = normalize(vec3(-0.62, 0.62, 0.48));
  float face = dot(n, sun);
  float light = 0.3 + 1.0 * max(face, 0.0) + 0.5 * max(-face, 0.0);
  light += 0.3 * max(dot(n, normalize(vec3(0.8, 0.3, -0.4))), 0.0);
  // Leaves deep in the spray, and those low on the tree, get less light.
  light *= 0.35 + 0.75 * loose;
  light *= 0.75 + 0.2 * at.y;
  light *= 0.72 + 0.56 * fract(seed * 7.3);
  vec3 leaf = c.rgb * mix(vec3(0.8, 0.88, 0.75), vec3(1.15, 1.05, 1.2), fract(seed * 3.7));
  if (kind > 0.5 && kind < 1.5) leaf = vec3(0.24, 0.22, 0.18);
  paint = leaf * light;
  if (hot >= 0.0) paint *= abs(spray - hot) < 0.5 ? 1.5 : 0.35;
  gl_Position = project(spin(p));
  if (size < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const leafFragment = `#version 300 es
precision mediump float;
in vec3 paint;
out vec4 ink;
void main() { ink = vec4(paint, 1.0); }`;

export type Pose = {
  angle: number;
  time: number;
  blend: number;
  scan: number;
  hot: number;
};
// Red, green, blue, and 1 when leaves fall.
export type Colour = [number, number, number, number];

// paintTree returns null when the browser cannot draw it.
export function paintTree(
  canvas: HTMLCanvasElement,
  wood: Wood,
  leaves: Leaves,
) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!gl) return null;
  const build = (first: string, second: string) => {
    const program = gl.createProgram()!;
    for (const [type, text] of [
      [gl.VERTEX_SHADER, first],
      [gl.FRAGMENT_SHADER, second],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        console.error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    return {
      program,
      at: (name: string) => gl.getAttribLocation(program, name),
      set: Object.fromEntries(
        "turn view time scan low high dim blend hot"
          .split(" ")
          .map((x) => [x, gl.getUniformLocation(program, x)]),
      ),
    };
  };
  const bark = build(woodVertex, woodFragment),
    leaf = build(leafVertex, leafFragment);
  if (!bark || !leaf) return null;

  const trunk = gl.createVertexArray();
  gl.bindVertexArray(trunk);
  const wide = wood.corners > 65535 ? 4 : 2;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ELEMENT_ARRAY_BUFFER,
    new Uint8Array(wood.body, wood.start, wood.indices * wide),
    gl.STATIC_DRAW,
  );
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Uint8Array(wood.body, wood.start + wood.indices * wide),
    gl.STATIC_DRAW,
  );
  for (const [name, size, from] of [
    ["at", 3, 0],
    ["uv", 2, 6],
  ] as const) {
    gl.enableVertexAttribArray(bark.at(name));
    gl.vertexAttribPointer(
      bark.at(name),
      size,
      gl.UNSIGNED_SHORT,
      true,
      10,
      from,
    );
  }
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    wood.picture,
  );
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR,
  );
  const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
  if (sharp)
    gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);

  const crown = gl.createVertexArray();
  gl.bindVertexArray(crown);
  const attribute = (
    name: string,
    size: number,
    step: number,
    from: number,
    each: number,
  ) => {
    const at = leaf.at(name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, step * 4, from * 4);
    gl.vertexAttribDivisor(at, each);
  };
  // One leaf: stem, two sides, tip.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([0, 0, -1, 0.42, 1, 0.42, 0, 1]),
    gl.STATIC_DRAW,
  );
  attribute("corner", 2, 2, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, leaves.data, gl.STATIC_DRAW);
  attribute("at", 3, stride, 0, 1);
  attribute("way", 3, stride, 3, 1);
  attribute("side", 3, stride, 6, 1);
  attribute("extra", 4, stride, 9, 1);
  const buffers = [gl.createBuffer(), gl.createBuffer()];
  let last: Float32Array<ArrayBuffer> | undefined;
  const view = { w: 1, h: 1, x: 1, y: 1, dx: 0, dy: 0 };
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);

  return {
    // One colour per record. Leaves fade from the colour before.
    colours(tones: Colour[]) {
      const fresh = new Float32Array(leaves.count * 4);
      for (let i = 0; i < leaves.count; i++)
        fresh.set(tones[leaves.data[i * stride + 11]], i * 4);
      gl.bindVertexArray(crown);
      for (const [buffer, values, name] of [
        [buffers[0], last || fresh, "tone"],
        [buffers[1], fresh, "next"],
      ] as const) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, values, gl.DYNAMIC_DRAW);
        attribute(name, 4, 4, 0, 1);
      }
      last = fresh;
    },
    // dx and dy move the tree to leave room for the text.
    size(w: number, h: number, dx: number, dy: number, zoom: number) {
      const ratio = Math.min(2, devicePixelRatio || 1);
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      gl.viewport(0, 0, canvas.width, canvas.height);
      Object.assign(view, { w, h, dx, dy, y: zoom, x: (zoom * h) / w });
    },
    draw(p: Pose) {
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      for (const { program, set } of [bark, leaf]) {
        gl.useProgram(program);
        gl.uniform2f(set.turn, Math.cos(p.angle), Math.sin(p.angle));
        gl.uniform4f(set.view, view.x, view.y, view.dx, view.dy);
        gl.uniform1f(set.time, p.time);
        gl.uniform1f(set.scan, p.scan);
        gl.uniform1f(set.blend, p.blend);
        gl.uniform1f(set.hot, p.hot);
        gl.uniform1f(set.dim, p.hot >= 0 ? 0.6 : 1);
        gl.uniform3fv(set.low, wood.low);
        gl.uniform3fv(set.high, wood.high);
        if (program === bark.program) {
          gl.bindVertexArray(trunk);
          gl.drawElements(
            gl.TRIANGLES,
            wood.indices,
            wide === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
            0,
          );
        } else {
          gl.bindVertexArray(crown);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, leaves.count);
        }
      }
    },
    // Where a spray appears, in pixels.
    spot(i: number, angle: number) {
      const { at, spread } = leaves.sprays[i];
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const px = at[0] * c - at[2] * s,
        far = 6.2 - (at[0] * s + at[2] * c);
      return {
        x: (0.5 + 0.5 * ((px * view.x) / far + view.dx)) * view.w,
        y: (0.5 - 0.5 * (((at[1] - 1.15) * view.y) / far + view.dy)) * view.h,
        near: far,
        r: ((spread * view.y) / far) * view.h * 0.5,
      };
    },
    end() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
