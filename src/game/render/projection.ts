/**
 * Where a point of the map lies on the screen, for the shaders and for the CPU. All in CSS pixels, as
 * camera and pointer are; `ratio` says how many pixels of the canvas each has. `left` and `top` are
 * the world point at the upper left corner of the screen.
 */
export interface Projection {
  left: number;
  top: number;
  zoom: number;
  width: number;
  height: number;
  ratio: number;
}

/** The canvas pixels that show this: what the canvas and the viewport must measure. */
export function canvasSize({ width, height, ratio }: Projection): {
  width: number;
  height: number;
} {
  return { width: Math.round(width * ratio), height: Math.round(height * ratio) };
}

export function toScreen(p: Projection, x: number, y: number): { x: number; y: number } {
  return { x: (x - p.left) * p.zoom, y: (y - p.top) * p.zoom };
}

// Guarded, so that one shader may have both directions.
const UNIFORMS = `
#ifndef PROJECTION
#define PROJECTION
uniform highp vec3 view; // left, top, zoom
uniform highp vec2 viewSize; // CSS pixels
uniform highp vec2 viewPixels; // canvas pixels
#endif
`;

/** GLSL: `vec4 onScreen(vec2 world)`, the clip position of a world point. */
export const ON_SCREEN = `${UNIFORMS}
highp vec4 onScreen(highp vec2 world) {
  highp vec2 at = (world - view.xy) * view.z / viewSize;
  return vec4(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, 0.0, 1.0);
}
`;

/**
 * GLSL: `vec2 underScreen(vec2 pixel)`, the world point under a pixel of the canvas. The pixel is
 * given as `gl_FragCoord.xy` is: from the lower left corner.
 */
export const UNDER_SCREEN = `${UNIFORMS}
highp vec2 underScreen(highp vec2 pixel) {
  highp vec2 at = vec2(pixel.x / viewPixels.x, 1.0 - pixel.y / viewPixels.y);
  return view.xy + at * viewSize / view.z;
}
`;

/** Gives the program in use what `ON_SCREEN` and `UNDER_SCREEN` need. */
export function setProjection(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  p: Projection,
): void {
  const pixels = canvasSize(p);
  gl.uniform3f(gl.getUniformLocation(program, 'view'), p.left, p.top, p.zoom);
  gl.uniform2f(gl.getUniformLocation(program, 'viewSize'), p.width, p.height);
  gl.uniform2f(gl.getUniformLocation(program, 'viewPixels'), pixels.width, pixels.height);
}
