const vertex = `
attribute vec2 corner;
varying vec2 uv;
void main() {
  uv = vec2(corner.x * .5 + .5, .5 - corner.y * .5);
  gl_Position = vec4(corner, 0., 1.);
}`;

const fragment = `
precision mediump float;
uniform vec2 page;
uniform vec2 origin;

uniform float radius;
uniform float strength;
varying vec2 uv;

void main() {
  vec2 offset = uv * page - origin;
  float localStrength = strength;
  vec2 ellipse = vec2(offset.x, offset.y / .76);
  float distanceFromCenter = length(ellipse);
  vec2 normal = normalize(ellipse + vec2(.001));
  float swell = 11. * sin(3. * atan(normal.y, normal.x) - radius * .009);
  float width = clamp(min(page.x, page.y) * .25, 105., 190.);
  float band = (distanceFromCenter - radius + swell) / width;
  float height = exp(-band * band);
  float slope = -1.414 * band * height;
  float opacity = height * localStrength * .55;
  vec3 tint = mix(vec3(.59, .69, .78), vec3(1.), smoothstep(-.40, .42, slope));
  gl_FragColor = vec4(tint, opacity);
}`;

export function createCenteredWave(width: number, height: number) {
  const canvas = document.createElement('canvas');
  // The wave is broad, so it can render at a bounded resolution.
  const scale = Math.min(1, 1280 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.className = 'drop-refraction';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: false });
  if (!gl) return;
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  if (!program || !buffer) return;

  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.uniform2f(gl.getUniformLocation(program, 'page'), width, height);
  gl.uniform2f(gl.getUniformLocation(program, 'origin'), width / 2, height / 2);

  const radiusUniform = gl.getUniformLocation(program, 'radius');
  const strengthUniform = gl.getUniformLocation(program, 'strength');

  return {
    canvas,
    paint(radius: number, strength: number) {
      if (gl.isContextLost()) return false;
      gl.uniform1f(radiusUniform, radius);
      gl.uniform1f(strengthUniform, strength);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    },
    dispose() {
      canvas.remove();
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}
