// A plain shaded 3D arrow, made the way a host would make its own 3D marker (docs/api.md, "A 3D marker of your own"): a `HostMarkerLayer` that
// makes its GL objects in `add`, frees them in `remove` and draws in `render` from the pose the viewer gives it. It is not a car, and kart3d
// ships nothing like it: the shape, the colour, the light, the size on the screen and the lean on a slope are all this file's.
import type { HostMarkerLayer, MarkerPose } from 'kart3d/route';

/** The arrow's length on the screen in CSS pixels: its size is the host's rule, kart3d gives only `metersPerPixel`. */
const LENGTH_PX = 44;
/** Magenta is a colour no basemap uses, so the browser checks can find the arrow in a screenshot. Shaded by the face the light falls on. */
const COLOR: [number, number, number] = [0.93, 0.05, 0.55];

/** The arrow in its own units: x to the right, y forward (the tip at 1), z up (the thickness). Counter-clockwise from outside. */
const TIP: [number, number] = [0, 1];
const LEFT_WING: [number, number] = [-0.5, 0.1];
const RIGHT_WING: [number, number] = [0.5, 0.1];
const NOTCH_LEFT: [number, number] = [-0.2, 0.1];
const NOTCH_RIGHT: [number, number] = [0.2, 0.1];
const TAIL_LEFT: [number, number] = [-0.2, -0.7];
const TAIL_RIGHT: [number, number] = [0.2, -0.7];
const THICKNESS = 0.14;
/** The arrow's whole length in its own units (tip at 1, tail at -0.7). */
const UNITS_LONG = 1.7;

/** Position and normal for each vertex, as the floats the shader reads: `x y z nx ny nz`. */
function buildMesh(): Float32Array {
  const out: number[] = [];
  const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number], n: [number, number, number]): void => {
    for (const p of [a, b, c]) out.push(p[0], p[1], p[2], n[0], n[1], n[2]);
  };
  const top = (p: [number, number]): [number, number, number] => [p[0], p[1], THICKNESS];
  const bottom = (p: [number, number]): [number, number, number] => [p[0], p[1], 0];
  const UP: [number, number, number] = [0, 0, 1];
  // The top face: the head, and the shaft as two triangles.
  tri(top(TIP), top(LEFT_WING), top(RIGHT_WING), UP);
  tri(top(NOTCH_LEFT), top(TAIL_LEFT), top(TAIL_RIGHT), UP);
  tri(top(NOTCH_LEFT), top(TAIL_RIGHT), top(NOTCH_RIGHT), UP);
  // The sides: for each edge of the outline (counter-clockwise from above, the inside on the left), a quad facing out.
  const outline = [TIP, LEFT_WING, NOTCH_LEFT, TAIL_LEFT, TAIL_RIGHT, NOTCH_RIGHT, RIGHT_WING];
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length] as [number, number];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const length = Math.hypot(dx, dy);
    const n: [number, number, number] = [dy / length, -dx / length, 0]; // out of the outline: to the right of the way it runs
    tri(bottom(p), bottom(q), top(q), n);
    tri(bottom(p), top(q), top(p), n);
  });
  return Float32Array.from(out);
}

const VERTEX = `#version 300 es
uniform mat4 u_matrix;   // model metres to clip space (the pose's)
uniform mat3 u_frame;    // the arrow's own axes (right, forward, up) after leaning on the slope
uniform float u_size;    // metres in one unit of the arrow
uniform float u_lift;    // metres to stand clear of the ground
in vec3 a_position;
in vec3 a_normal;
out float v_light;
void main() {
  vec3 metres = u_frame * (a_position * u_size) + vec3(0.0, 0.0, u_lift);
  gl_Position = u_matrix * vec4(metres, 1.0);
  vec3 n = normalize(u_frame * a_normal);
  // One light from above and behind the arrow's right shoulder, plus a floor of ambient: plain, and the same in both themes.
  v_light = 0.42 + 0.58 * max(dot(n, normalize(vec3(0.35, -0.25, 0.9))), 0.0);
}`;

const FRAGMENT = `#version 300 es
precision mediump float;
uniform vec3 u_color;
in float v_light;
out vec4 outColor;
void main() {
  outColor = vec4(u_color * v_light, 1.0); // premultiplied, and opaque
}`;

/** What the browser checks read to see the layer working. */
export interface LayerArrowStats {
  adds: number;
  removes: number;
  /** Draws that reached `render`. */
  renders: number;
  /** The context the last `add` was given was lost when `remove` was called with it. */
  removedWithLostContext: number;
  /** The last pose, as plain numbers. */
  last: {
    matrix: number[];
    metersPerPixel: number;
    position: [number, number];
    course: number;
    cameraBearing: number;
    cameraPitch: number;
    mode: '2d' | '3d';
    progress_m: number;
    playing: boolean;
    ahead: number | null;
    behind: number | null;
    right: number | null;
    left: number | null;
  } | null;
}

export interface LayerArrow {
  layer: HostMarkerLayer;
  stats: LayerArrowStats;
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type) as WebGLShader;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`The arrow's shader did not compile: ${gl.getShaderInfoLog(shader) ?? ''}`);
  return shader;
}

interface Made {
  program: WebGLProgram;
  vao: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
  vertices: number;
  uniforms: Record<'matrix' | 'frame' | 'size' | 'lift' | 'color', WebGLUniformLocation | null>;
}

/** The leaning frame: the arrow's up is the ground's normal, found from the heights `groundAt` gives a few metres around it. Column-major (right, forward, up). */
export function leanFrame(pose: Pick<MarkerPose, 'groundAt'>, reach_m: number): Float32Array {
  const read = (forward: number, right: number): number => pose.groundAt(forward, right) ?? 0;
  const dForward = (read(reach_m, 0) - read(-reach_m, 0)) / (2 * reach_m); // metres of rise per metre ahead
  const dRight = (read(0, reach_m) - read(0, -reach_m)) / (2 * reach_m);
  // Up is (-dRight, -dForward, 1) normalised; forward is the model's y, taken out of the lean; right is forward x up.
  const n = Math.hypot(dRight, dForward, 1);
  const up: [number, number, number] = [-dRight / n, -dForward / n, 1 / n];
  const dot = up[1]; // y . up
  let f: [number, number, number] = [0 - dot * up[0], 1 - dot * up[1], 0 - dot * up[2]];
  const fl = Math.hypot(...f);
  f = [f[0] / fl, f[1] / fl, f[2] / fl];
  const r: [number, number, number] = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
  return Float32Array.of(r[0], r[1], r[2], f[0], f[1], f[2], up[0], up[1], up[2]);
}

export function createLayerArrow(): LayerArrow {
  const stats: LayerArrowStats = { adds: 0, removes: 0, renders: 0, removedWithLostContext: 0, last: null };
  let made: Made | null = null;

  const layer: HostMarkerLayer = {
    add(gl) {
      stats.adds++;
      const program = gl.createProgram() as WebGLProgram;
      gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`The arrow's program did not link: ${gl.getProgramInfoLog(program) ?? ''}`);
      const mesh = buildMesh();
      const vao = gl.createVertexArray() as WebGLVertexArrayObject;
      const buffer = gl.createBuffer() as WebGLBuffer;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, 'a_position');
      const normal = gl.getAttribLocation(program, 'a_normal');
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(normal);
      gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, 24, 12);
      gl.bindVertexArray(null);
      made = {
        program,
        vao,
        buffer,
        vertices: mesh.length / 6,
        uniforms: {
          matrix: gl.getUniformLocation(program, 'u_matrix'),
          frame: gl.getUniformLocation(program, 'u_frame'),
          size: gl.getUniformLocation(program, 'u_size'),
          lift: gl.getUniformLocation(program, 'u_lift'),
          color: gl.getUniformLocation(program, 'u_color'),
        },
      };
    },

    remove(gl) {
      stats.removes++;
      const gone = made;
      made = null;
      // After a lost context there is nothing to free, and asking only fills the console with warnings.
      if (gl.isContextLost()) {
        stats.removedWithLostContext++;
        return;
      }
      if (!gone) return;
      gl.deleteBuffer(gone.buffer);
      gl.deleteVertexArray(gone.vao);
      gl.deleteProgram(gone.program);
    },

    render(gl, pose) {
      if (!made) return;
      stats.renders++;
      const size = (LENGTH_PX * pose.metersPerPixel) / UNITS_LONG; // metres in one unit: a fixed length on the screen
      const lean = leanFrame(pose, Math.max(size, 0.5));
      stats.last = {
        matrix: [...pose.matrix],
        metersPerPixel: pose.metersPerPixel,
        position: [pose.position[0], pose.position[1]],
        course: pose.course,
        cameraBearing: pose.cameraBearing,
        cameraPitch: pose.cameraPitch,
        mode: pose.mode,
        progress_m: pose.frame.progress_m,
        playing: pose.frame.playing,
        ahead: pose.groundAt(10, 0),
        behind: pose.groundAt(-10, 0),
        right: pose.groundAt(0, 10),
        left: pose.groundAt(0, -10),
      };
      // The face order is counter-clockwise from outside in the model, and stays so on the screen: the back faces are the ones to cull.
      gl.enable(gl.CULL_FACE);
      gl.frontFace(gl.CCW);
      gl.cullFace(gl.BACK);
      gl.useProgram(made.program);
      gl.uniformMatrix4fv(made.uniforms.matrix, false, pose.matrix);
      gl.uniformMatrix3fv(made.uniforms.frame, false, lean);
      gl.uniform1f(made.uniforms.size, size);
      gl.uniform1f(made.uniforms.lift, 2 * pose.metersPerPixel); // two pixels clear of the ground, so the terrain's own mesh never cuts it
      gl.uniform3fv(made.uniforms.color, COLOR);
      gl.bindVertexArray(made.vao);
      gl.drawArrays(gl.TRIANGLES, 0, made.vertices);
      gl.bindVertexArray(null);
    },
  };
  return { layer, stats };
}
