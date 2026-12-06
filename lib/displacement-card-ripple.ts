// Optical renderer ported from the UI Icons Curve and Drag transition.
const vertex = `
attribute vec2 corner;
varying vec2 uv;
void main() {
  uv = vec2(corner.x * .5 + .5, .5 - corner.y * .5);
  gl_Position = vec4(corner, 0., 1.);
}`;

const fragment = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D scene;
uniform vec2 page;
uniform vec2 origin;
uniform float radius;
uniform float strength;
uniform float launch;
uniform vec3 paletteA;
uniform vec3 paletteB;
uniform vec3 paletteC;
uniform float paletteStrength;
uniform float dispersion;
varying vec2 uv;

// Ease the sampling ray toward the edge before it can repeat border pixels.
vec2 limitToPage(vec2 point, vec2 shift) {
  vec2 space = mix(point, page - point, step(vec2(0.), shift));
  return shift * (1. - exp(-space / max(abs(shift), vec2(.001))));
}

void main() {
  vec2 point = uv * page;
  vec2 offset = point - origin;
  float distanceFromCenter = length(vec2(offset.x, offset.y / .76));
  vec2 direction = offset / max(distanceFromCenter, .001);
  float width = clamp(min(page.x, page.y) * .25, 105., 190.);
  float center = distanceFromCenter / width;
  float originWeight = 1. - exp(-center * center);
  float azimuth = atan(direction.y / .76, direction.x + .0001);
  float swell = 11. * sin(3. * azimuth - radius * .009) * originWeight * launch;
  float band = (distanceFromCenter - radius + swell) / width;
  float height = exp(-band * band);
  float slope = band * height;

  // Roll off the Snell ray smoothly so the crest stretches without folding its shoulders.
  float incident = 2.8 * slope;
  float sine = incident * inversesqrt(1. + incident * incident);
  float ray = tan(asin(sine) - asin(sine / 1.48));
  float power = strength * originWeight;
  float bend = width * ray * .92 * power;
  vec2 samplePoint = (point + limitToPage(point, direction * bend)) / page;

  // Keep the small color fringe on the warped ray, including at the page boundary.
  vec2 spread = direction * slope * slope * min(power, 1.) * 7. * dispersion;
  vec2 samplePixels = samplePoint * page;
  vec3 color = vec3(
    texture2D(scene, (samplePixels + limitToPage(samplePixels, -spread)) / page).r,
    texture2D(scene, samplePoint).g,
    texture2D(scene, (samplePixels + limitToPage(samplePixels, spread)) / page).b
  );

  // Carry the old crest light and shadow with the wave, plus the image's own highlights.
  float light = dot(direction, normalize(vec2(-.55, -.8)));
  float facing = .5 + .5 * light;
  float luminance = dot(color, vec3(.2126, .7152, .0722));
  float reflection = smoothstep(.18, .82, luminance) * max(slope, 0.);
  float glint = reflection * facing * originWeight * min(strength, 1.) * .22;
  vec3 reflectedColor = mix(color, vec3(1.), .34);
  color += (1. - color) * reflectedColor * glint;
  color += vec3(.045, .060, .079) * height * power;
  color -= vec3(.105, .118, .136) * (1.414 * slope) * light * power;
  color -= vec3(.068, .052, .033) * max(0., 1.414 * slope) * power;
  // Carry the page's own palette along the moving crest.
  float flow = azimuth - radius * .007 + band * 1.7;
  vec3 weights = pow(.5 + .5 * cos(flow + vec3(0., 2.0944, 4.1888)), vec3(2.5));
  vec3 reflected = (paletteA * weights.x + paletteB * weights.y + paletteC * weights.z) /
    (weights.x + weights.y + weights.z);
  float tint = paletteStrength * power * (.17 * height + .27 * abs(slope));
  color = mix(color, mix(reflected, vec3(1.), .38), min(.36, tint));
  gl_FragColor = vec4(color, 1.);
}`;

function samplePalette(scene: HTMLCanvasElement) {
  const sampler = document.createElement('canvas');
  sampler.width = 56;
  sampler.height = 40;
  const context = sampler.getContext('2d');
  if (!context) return [];
  context.drawImage(scene, 0, 0, sampler.width, sampler.height);
  const { data } = context.getImageData(0, 0, sampler.width, sampler.height);
  const buckets = Array.from({ length: 12 }, (_, index) => ({
    index, weight: 0, color: [0, 0, 0],
  }));
  for (let pixel = 0; pixel < data.length; pixel += 4) {
    const r = data[pixel] / 255, g = data[pixel + 1] / 255, b = data[pixel + 2] / 255;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (chroma < .055 || data[pixel + 3] < 128) continue;
    const hue = Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b);
    const index = (Math.round(hue * 6 / Math.PI) + 12) % 12;
    const weight = chroma * (.5 + chroma);
    const bucket = buckets[index];
    bucket.weight += weight;
    bucket.color[0] += r * weight;
    bucket.color[1] += g * weight;
    bucket.color[2] += b * weight;
  }
  const ranked = buckets.filter(bucket => bucket.weight > .18).sort((a, b) => b.weight - a.weight);
  const palette: typeof buckets = [];
  for (const bucket of ranked) {
    if (palette.some(color => [0, 1, 11].includes((color.index - bucket.index + 12) % 12))) continue;
    palette.push(bucket);
    if (palette.length === 3) break;
  }
  return palette.map(({ color, weight }) => color.map(channel => channel / weight));
}

export function createCardRipple(scene: HTMLCanvasElement, width: number, height: number, x: number, y: number, dispersion: number) {
  const canvas = document.createElement('canvas');
  canvas.width = scene.width;
  canvas.height = scene.height;
  canvas.className = 'drop-refraction';
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) return;
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  if (!program || !buffer || !texture) return;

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
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.uniform2f(gl.getUniformLocation(program, 'page'), width, height);
  gl.uniform2f(gl.getUniformLocation(program, 'origin'), x, y);
  const radiusUniform = gl.getUniformLocation(program, 'radius');
  const strengthUniform = gl.getUniformLocation(program, 'strength');
  const launchUniform = gl.getUniformLocation(program, 'launch');
  gl.uniform1f(gl.getUniformLocation(program, 'dispersion'), dispersion);
  const palette = samplePalette(scene);
  if (palette.length) {
    for (const [index, name] of ['paletteA', 'paletteB', 'paletteC'].entries()) {
      gl.uniform3fv(gl.getUniformLocation(program, name), palette[index % palette.length]);
    }
    gl.uniform1f(gl.getUniformLocation(program, 'paletteStrength'), 1);
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene);

  return {
    canvas,
    paint(radius: number, strength: number, launch: number) {
      if (gl.isContextLost()) return false;
      gl.uniform1f(radiusUniform, radius);
      gl.uniform1f(strengthUniform, strength);
      gl.uniform1f(launchUniform, launch);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    },
    dispose() {
      canvas.remove();
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}
