import {cinema} from './edition.js';
import * as T from 'three';
import { random, clamp } from './math.js';
import { createCrown, mistShader } from './downpourCrown.js';
import { apertures, sunFrame } from './sunlight.js';

// A shutter integrates a moving drop into a capsule. Project the velocity
// before constructing it so both off-centre telephoto crops and camera
// recoil see the right parallax. The aperture and pixel filter then spread
// the energy over a finite width, even at a fraction of a pixel.
const optics = /* glsl */`
${apertures}
uniform vec4 rainLens;    // aspect, film height, focus distance, magnification
uniform vec4 rainLight;   // direct sun, gold, cloud break, lightning
uniform vec4 rainState;   // rainfall, shutter scale, passing front, sampling compensation
uniform vec4 rainSubject; // dog's position, rise, side of the distant lightning
uniform vec4 rainAir;     // squall, gust, far curtain, flash age
uniform vec3 rainSun;
uniform vec3 rainEye, rainSpin;
uniform sampler2D rainCanopy;
uniform float rainTime, rainWind;
varying vec4 trail;
varying vec4 water;
varying vec3 sparkle;
varying vec4 reflection;
#ifdef RAIN_ANCHOR
  varying vec3 pearl;
  varying vec4 plume;
#endif
// Read the same cutouts that cast shadows on the front bank. Small
// satellites can actually emerge from the shade as they climb.
float catchLight(vec3 p) {
  float light = 1.;
  if (p.y < 1.07 && p.z > -6.41 && p.z < -2.87) {
    vec2 ground = p.xz + vec2(.986486, .418919) * p.y;
    vec2 uv = (ground + vec2(6.45, 7.0)) / vec2(13., 4.75);
    float leaf = textureLod(rainCanopy, uv, 0.).r;
    light -= .83 * smoothstep(p.y + .027, p.y + .092, leaf);
  }
  float shaft = source.w > .001 ? inShaft(p) : 0.;
  float wave = .5 + .5 * sin(1.12 * p.x + .84 * p.y - .284 * p.z - rainTime * .647);
  return light * rainLight.x * (.38 + .42 * wave + 1.86 * shaft);
}
float strikeLight(vec3 p, float depth) {
  float x = p.x / depth - rainSubject.w * .253;
  float y = (p.y - 1.12) / depth - .118;
  float falloff = 1. / (1. + 6.51*x*x + 7.6*y*y);
  return rainLight.w * (.28 + .72 * smoothstep(1.86, 13., depth)) * (.31 + .91 * falloff);
}
void exposeDrop(vec3 p, vec3 v, float radius, float seed, float power, float shutter, float spray) {
  vec4 eye = viewMatrix * vec4(p, 1.);
  if (eye.z >= -.17) return;
  float depth = -eye.z;
  float scale = .5 * rainLens.y * projectionMatrix[1][1] / depth;
  // Leaning changes both position and aim. The camera's counter-pan
  // cancels some motion at the convergence plane, but not near the lens.
  vec3 motion = mat3(viewMatrix) * (v - rainEye) - cross(rainSpin, eye.xyz);
  vec2 tangent = motion.xy + eye.xy * (motion.z / depth);
  float speed = length(tangent);
  vec2 along = speed > .0001 ? tangent / speed : vec2(0., -1.);
  vec2 side = vec2(along.y, -along.x);
  float focal = clamp((rainLens.w - 1.) * .64, .0, 1.);
  float coc = abs(1. / depth - 1. / rainLens.z) * rainLens.y * (.0081 + .015 * focal * focal);
  float pixelRadius = radius * scale;
  float defocus = min(coc, rainLens.y * .026);
  float width = sqrt(1.93 + 3.93 * pixelRadius * pixelRadius + 1.52 * defocus * defocus);
  float close = 1. - smoothstep(.31, 1.16, depth);
  float len = min(.078 * rainLens.y, .5 * shutter * scale * speed) * (1. - .34 * focal - .36 * close);
  float blur = clamp(1.13 * defocus / width, .0, 1.);
  vec2 corner = vec2((gl_VertexID == 1 || gl_VertexID == 2) ? 1. : -1.,
                       gl_VertexID < 2 ? -1. : 1.);
  vec2 offset = side * (corner.x * width) + along * (corner.y * (len + width));
  gl_Position = projectionMatrix * eye;
  vec2 screen = gl_Position.xy * vec2(rainLens.x, 1.) / depth;
  gl_Position.xy += (2. * gl_Position.w / rainLens.y) * offset / vec2(rainLens.x, 1.);
  // The two ends of a falling streak have different distances from the
  // eye. Interpolate their reciprocal depths against the scene depth
  // buffer. The cap at a leaf stays there when the camera moves sideways.
  float dz = motion.z * corner.y * len / max(.001, speed * scale);
  gl_Position.z += projectionMatrix[3][2] * dz / max(.1, depth - dz);
  float ratio = len / width;
  trail = vec4(corner.x, corner.y * (1. + ratio), ratio, blur);
  vec2 key = mix(rainSun.xy, vec2(rainSubject.w*.513, .48), rainLight.w);
  vec2 sunward = normalize(key + vec2(-.001, .001));
  vec2 axis = vec2(dot(sunward, side), dot(sunward, along));
  #ifdef RAIN_ANCHOR
    plume = vec4(0.);
    pearl = vec3(axis, spray * smoothstep(.19, 1.14, pixelRadius) * (1. - smoothstep(.39, 1.65, ratio)));
  #endif

  // Water reflects sky at one edge and refracts the darker ground at the
  // other. Its oscillating surface only occasionally catches direct light.
  float sun = catchLight(p);
  float warm = clamp(.843 * rainLight.z + .84 * rainLight.y, .0, 1.);
  float jitter = sin(2.23 * p.y + 29.7 * seed + 3.17 * p.z + rainTime * 3.66);
  float caustic = smoothstep(.17, .993, jitter);
  float glint = sun * (.024 + .38 * caustic * caustic + .158 * spray);
  float flash = strikeLight(p, depth);
  float elevation = (p.y - 1.12) / depth;
  float sky = smoothstep(-.046, .152, elevation);
  float haze = 1. - smoothstep(.014, .135, abs(elevation - .037));
  float back = clamp(.093 + .91 * seed + .209 * caustic - .215 * sky + .143 * spray, .0, 1.);
  // A dark field occupies a large part of the reflected environment.
  // Only the outward-facing flank returns the much brighter sky.
  vec3 dark = vec3(.006, .011, .016) +
    vec3(.68, .865, 1.) * (sky * (.011 + .038 * blur) + .027 * haze);
  vec3 light = mix(vec3(.424, .594, .762), vec3(1., .847, .614), warm);
  float skyFill = sky * warm * (.036 + .082 * rainLight.x);
  vec3 color = mix(dark, light, back * back * (.81 + .19 * caustic));
  color += skyFill * vec3(.727, .697, .639);
  color += flash * vec3(.284, .389, .544);
  vec3 tint = mix(vec3(.791, .922, 1.), vec3(1., .808, .449), warm);
  sparkle = tint * (.038 + .147 * caustic + 1.23 * glint + flash * .593 + spray * .139);
  // Pulsed light exposes a second, much shorter image within the same
  // trail. The pulse crosses the shutter together on the whole field.
  float pulse = flash * (1. - smoothstep(.061, .154, rainAir.w));
  float glintAt = mix((fract(seed * 27.371) - .5) * 1.39, clamp(6.1 - rainAir.w * 116., -.67, .67), pulse);
  reflection = vec4(glintAt, (.197 + 1.21 * glint + .391 * spray) * (.34 + caustic) + pulse * 1.54,
    axis.x, fract(13.1 * seed));
  float footprint = clamp(4.51 * pixelRadius / width, .0, 1.);
  float fade = 1. - .56 * smoothstep(11.2, 28., depth);
  float density = mix(.439 + .146 * seed + glint * .082, .862, spray);
  float alpha = power * density * fade * footprint * (1. - .589 * blur) * (1. - .72 * close);
  alpha *= smoothstep(.17, .44, depth);
  // The shaded half of a falling drop still transmits the cloud and
  // open horizon behind it. Don't draw opaque charcoal dashes there.
  float shadow = (1. - smoothstep(.051, .42, back)) * max(haze,sky);
  alpha *= 1. - .68 * shadow * (1. - spray);
  float aim = 1. - smoothstep(.089, .488, length(screen));
  alpha *= 1. - aim * (.124 + .36 * blur) * (1. - spray);
  ${cinema?`
  // Resolve the near drops against a much slower moving distant curtain.
  // Low grazing light catches broken glints on the outer surface.
  float sheet = smoothstep(4.,17.,depth);
  float rimSun = glint * (.41 + .59 * back) * (1.-sheet);
  alpha *= .86 + .23 * caustic - .21 * sheet + .24 * spray;
  color += tint * (.18 * rimSun + .039 * spray * back);
  sparkle *= .66 + .49 * caustic + .19 * rimSun;
  water.a *= mix(.91,.581,warm)*mix(1.,.751,sky);
  `:''}
  water = vec4(color, min(.91, alpha));
}
`;

const fragmentShader = /* glsl */`
varying vec4 trail;
varying vec4 water;
varying vec3 sparkle;
varying vec4 reflection;
#ifdef RAIN_ANCHOR
  varying vec3 pearl;
  varying vec4 plume;
  ${mistShader}
#endif
void main() {
  #ifdef RAIN_ANCHOR
    if (plume.w != .0) {
      gl_FragColor = plume.w < .0 ? wetLip() : mist();
      #include <colorspace_fragment>
      return;
    }
  #endif
  float u = trail.x;
  float v = trail.y;
  float t = v / (1. + trail.z);
  float taper = smoothstep(.61, 3.14, trail.z);
  float blur = trail.w;
  float tilt = reflection.z;
  // The leading edge sweeps a broader arc than the tail. A large,
  // defocused drop preserves the shaded and sunlit aperture edges.
  float scale = taper * (.093 + .212 * reflection.w) * (1. - .61 * blur);
  u *= 1. + scale * (.39 - .68 * t);
  u += .084 * taper * tilt * (t * t - .37);
  float ends = max(.0, abs(v) - trail.z);
  float r2 = u * u + ends * ends;
  float d = max(.0, 1. - r2);
  // Resolve a darker refracted core beside a thin specular crescent.
  // As focus falls away they merge into the image of the aperture.
  float soft = d * d;
  float disc = mix(soft * d, d * (1.42 - .42 * d), blur * blur);
  // Water rotates during a single exposure. Each facet spends a different
  // part of the interval reflecting the sky. Defocus blends those flashes.
  float sweep = t - reflection.x * .69;
  float sheen = max(.0, 1. - sweep * sweep * (1.36 + 2.64 * reflection.w));
  float facet = (.22 + .36 * reflection.w) * taper * (1. - .74 * blur);
  float shutter = (1. - .378 * t * t + .095 * t) * (1. - smoothstep(.61, 1., abs(t)));
  shutter *= 1. + facet * (1.36 * sheen - .64);
  float rim = u - tilt * (.279 + .156 * blur);
  float spec = max(.0, 1. - 4.71 * rim * rim);
  float local = v - reflection.x * trail.z;
  float bead = max(.0, 1. - .575 * local * local - 1.54 * rim * rim);
  float tip = max(.0, 1. - 36. * (t - .684) * (t - .684));
  float glint = (.092 + .844 * spec * spec) * (.372 + .628 * shutter);
  float shine = reflection.y * bead * bead;
  float tailLight = tip * tip * taper * (.094 + .329 * reflection.w) * (1. - blur);
  vec3 c = water.rgb * (.829 + .68 * tilt * u) + sparkle * (glint + .947 * shine + tailLight);
  shutter = min(1.27, shutter + .83 * shine + .322 * tailLight);
  #ifdef RAIN_ANCHOR
    // As the thrown beads reach their apex the streak collapses to a
    // sphere. Retain its reflected sky, dark centre and inverted caustic.
    vec2 xy = vec2(u, t);
    vec2 a = xy - .34 * pearl.xy;
    vec2 b = xy + .45 * pearl.xy;
    float specular = max(.0, 1. - 7.5 * dot(a, a));
    float focus = max(.0, 1. - 4.1 * dot(b, b));
    float fresnel = smoothstep(.05, .88, dot(xy, xy));
    vec3 glass = (.048 + .46 * fresnel) * water.rgb + .43 * focus * water.rgb;
    glass += (specular * specular * 2.28 + .38 * focus) * sparkle;
    c = mix(c, glass, pearl.z);
    disc = mix(disc, min(1., d * 1.58), pearl.z);
  #endif
  gl_FragColor = vec4(c, min(.94, water.a * disc * shutter));
  #include <colorspace_fragment>
}
`;

const showers = /* glsl */`
attribute vec4 parcel;   // metres from camera, initial x/y, horizontal drag
attribute vec4 drop;     // physical radius, fall speed, appearance, threshold
uniform float rainFlow;
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  float seed = drop.z;
  float d = parcel.x;
  float plane = min(1., d * .33);
  float margin = 1. - smoothstep(1., 4.36, d);
  float w = d * (rainLens.x * .787 + .109) + .49 + .466 * margin;
  float h = d * .946 + .35 + .217 * margin;
  float x0 = mod(parcel.y * w + rainFlow * parcel.w, w) - w * .5;
  float descent = parcel.z - rainTime * drop.y / h;
  float y = (fract(descent) - .5) * h + 1.12 + d * .056;
  if (y < .015) return;
  // The leading pressure wave strikes the bank at the same phase as the
  // grass shader. Differentiate the displacement to expose the actual
  // tangent of each path, including the component towards the camera.
  float a = 1.84 * rainTime + 1.52 * d + 6.28 * seed;
  float b = 3.16 * rainTime - 1.41 * d + 1.47 * seed;
  float shear = (.061 + .091 * fract(seed * 13.27)) * plane;
  float depth = d + .156 * plane * cos(a) + (y - 1.12) * shear;
  float vz = .28704 * plane * sin(a) + shear * drop.y;
  float speed = rainWind * parcel.w;
  float crest = 1.44*x0 + .66*depth - 5.42*rainTime + .89*y;
  float swell = 1.67*x0 + .87*depth - 2.49*rainTime + .449*y;
  float surge = plane * (.011 + .066 * rainAir.x + .036 * rainAir.y);
  float drift = plane * (.067 * sin(a) + .044 * sin(b) + .068 * cos(swell));
  float x = x0 + drift + surge * cos(crest);
  float vx = speed + plane * (.12328 * cos(a) + .13904 * cos(b));
  vx -= .068 * plane * sin(swell) * (1.67*speed - .87*vz - 2.49 - .449*drop.y);
  vx -= surge * sin(crest) * (1.44*speed - .66*vz - 5.42 - .89*drop.y);
  float front = 1.32*x - rainFlow - 1.66*rainTime + .22*depth + .52*y;
  float fold = 2.51*x - 3.21*rainTime + .83*y - 1.49*depth;
  float band = .521 + .31*sin(front) + .149*sin(fold) + .117*sin(crest);
  float farBank = smoothstep(7.9, 19.8, depth);
  // Thin curtains slant with the wind. The distant ones sweep the
  // foothills before the shower reaches the lens.
  float stripe = .69*x + .24*y + .13*depth - .531*rainFlow - .47*rainTime;
  float slant = .5 + .365*sin(stripe) + .135*sin(2.84*stripe + .29*depth);
  band = mix(band, .36*band + .71*slant, farBank);
  float lateral = clamp(x / (depth * rainLens.x), -.42, .42);
  float offshore = rainAir.z * smoothstep(.136, .52, rainAir.z);
  float rainfall = mix(rainState.x, max(rainState.x, offshore*.52), farBank);
  float cover = (rainfall - lateral * rainState.z) * (.379 + 1.17 * band);
  // A long lens resolves finer rain against the far side of the meadow.
  float detail = smoothstep(1., 2.52, rainLens.w) * smoothstep(2.95, 9.1, depth);
  cover *= 1. + .39 * detail;
  float gain = smoothstep(drop.w - .09, drop.w + .096, cover);
  if (gain < .005) return;
  gain *= smoothstep(.0, .14, rainfall) * (.741 + .791 * band) * rainState.w;
  gain *= 1. + .173 * smoothstep(.85, 2.3, depth) * (1. - farBank);
  gain *= 1. + .248 * detail * rainLight.z + .592 * farBank;
  gain *= 1. + rainLight.z * (.19 - .28 * smoothstep(.677, 1., drop.w));
  // The low bank receives the large, resolved impacts in its own pass.
  float bank = smoothstep(3.04, 3.71, depth) * (1. - smoothstep(5.87, 6.45, depth));
  gain *= mix(1., smoothstep(.377, .915, y), bank);
  // Keep the broadest foreground bokeh from drowning out an expression.
  if (depth < 3. && rainSubject.z > .36) {
    vec2 face = vec2(rainSubject.x, .65 - .55 * (1. - rainSubject.z));
    vec2 q = (vec2(x, y) - cameraPosition.xy) / depth -
      (face - cameraPosition.xy) / max(1., cameraPosition.z - rainSubject.y);
    gain *= 1. - .46 * (1. - smoothstep(.031, .117, length(q))) * smoothstep(.36, .79, rainSubject.z);
  }
  // Re-use a trajectory after it leaves the frustum. The new drop has
  // its own reflecting facet, independent of both size and shutter time.
  float surface = fract(seed + .618034 * floor(descent));
  float shutter = (.0067 + .0032 * fract(13.49 * seed) + .00079 * slant) * rainState.y;
  shutter *= 1. - .19 * rainLight.x - .29 * rainLight.w;
  exposeDrop(vec3(x, y, -depth), vec3(vx, -drop.y, vz), drop.x, surface, gain, shutter, 0.);
}
`;

const capacity = 8400;
function veil() {
  const rng = random(720269);
  const parcel = new Float32Array(capacity * 4);
  const drop = new Float32Array(capacity * 4);
  for (let i = 0; i < capacity; i++) {
    const k = i * 4;
    const layer = rng();
    // Stratify the frustum. Distant fine droplets mostly contribute to
    // atmospheric extinction, so sample their larger neighbours instead.
    const z = rng();
    const distance = layer < .0041 ? .418 + .53 * z :
      layer < .082 ? .872 + 2.278 * Math.sqrt(z) :
        layer < .487 ? 3.15 + 5.72 * z : 8.87 + 18.34 * z;
    const diameter = .814 + 3.212 * rng() ** 1.92 + .324 * layer;
    parcel[k] = distance;
    parcel[k + 1] = rng();
    parcel[k + 2] = rng();
    parcel[k + 3] = 1.18 - .109 * diameter + .203 * (rng() - .5);
    drop[k] = .0005 * diameter;
    drop[k + 1] = 9.65 - 10.3 * Math.exp(-.6 * diameter);
    drop[k + 2] = rng();
    drop[k + 3] = rng();
  }
  const g = new T.InstancedBufferGeometry();
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(12), 3));
  g.setAttribute('parcel', new T.InstancedBufferAttribute(parcel, 4));
  g.setAttribute('drop', new T.InstancedBufferAttribute(drop, 4));
  return g;
}

export function createDownpour(scene, camera, reeds) {
  const uniforms = {
    ...sunFrame(camera),
    rainCanopy: reeds?.rainAnchors?.uniforms?.uHeight || { value: null },
    rainLens: { value: new T.Vector4(1, 1080, 5.55, 1) },
    rainLight: { value: new T.Vector4() },
    rainState: { value: new T.Vector4() },
    rainSubject: { value: new T.Vector4() },
    rainAir: { value: new T.Vector4(0, 0, 0, 12) },
    rainSun: { value: new T.Vector3(-.73, .74, -.31) },
    rainEye: { value: new T.Vector3() },
    rainSpin: { value: new T.Vector3() },
    rainWind: { value: 0 }, rainFlow: { value: 0 }, rainTime: { value: 0 }
  };
  const g = veil();
  const field = new T.Mesh(g, new T.ShaderMaterial({
    uniforms, vertexShader: optics + showers, fragmentShader,
    transparent: true, depthWrite: false
  }));
  field.name = 'Passing shower';
  field.frustumCulled = field.visible = false;
  field.renderOrder = 30;
  scene.add(field);
  const crown = createCrown(scene, reeds?.rainAnchors, uniforms, optics, fragmentShader);
  const eye = camera.position.clone(), orientation = camera.quaternion.clone();
  const rotation = new T.Quaternion();
  let last = -1, flow = 0, exposure = 1, front = 0;
  function update(t, dt, pack = {}) {
    const w = pack.weather;
    const rain = clamp(w?.rain ?? 0), wet = clamp(w?.wet ?? 0);
    const economy = pack.quality === 1;
    const curtain = clamp(w?.curtain ?? rain);
    field.visible = rain > .003 || curtain > .136;
    crown?.(rain, wet, economy);
    if (!field.visible && wet < .12) return;
    const squall = clamp(w?.squall ?? 0), gust = clamp(w?.gust ?? 0);
    const wind = .212 + 1.93 * (pack.wind ?? .64) + .927 * squall + .592 * gust;
    if (last < 0 || t < last || t - last > .33) {
      flow = t * wind;
      front = 0;
      exposure = 1;
      uniforms.rainEye.value.set(0, 0, 0);
      uniforms.rainSpin.value.set(0, 0, 0);
    } else if (t > last) {
      const step = t - last;
      uniforms.rainEye.value.subVectors(camera.position, eye).multiplyScalar(1 / step).clampLength(0, 1.68);
      rotation.copy(orientation).invert().multiply(camera.quaternion);
      uniforms.rainSpin.value.set(rotation.x, rotation.y, rotation.z)
        .multiplyScalar((rotation.w < 0 ? -2 : 2) / step).clampLength(0, .42);
      flow += step * .5 * (uniforms.rainWind.value + wind);
      // On a slow frame, lengthen the exposure gradually. Varying it
      // abruptly would make the whole field of streaks pulse in unison.
      const shutter = clamp(.66 + 20.4 * (dt || step), .83, 1.43);
      exposure += (shutter - exposure) * (1 - Math.exp(-step * 5.31));
      const slope = clamp((rain - uniforms.rainState.value.x) / step, -.5, .5);
      front += (slope - front) * (1 - Math.exp(-step * 6.91));
    }
    eye.copy(camera.position);
    orientation.copy(camera.quaternion);
    last = t;
    uniforms.rainFlow.value = flow;
    uniforms.rainWind.value = wind;
    uniforms.rainTime.value = t;
    const aspect = pack.aspect ?? camera.aspect;
    const zoom = pack.zoom ?? 1;
    uniforms.rainLens.value.set(aspect, pack.height || 1080, Math.max(.2, pack.focus || 5.55), zoom);
    uniforms.rainLight.value.set(w?.sun ?? 1, w?.gold ?? 0, w?.sunbreak ?? 0, w?.flash ?? 0);
    uniforms.rainAir.value.set(squall, gust, curtain, w?.flashAge ?? .047);
    uniforms.rainSun.value.set(w?.sunX ?? -.73, w?.sunY ?? .74, w?.sunZ ?? -.31);
    uniforms.rainSubject.value.set(pack.dogX ?? 0, pack.dogZ ?? -4, pack.rise ?? 0, w?.flashSide ?? -1);
    uniforms.rainState.value.set(rain, exposure, front, (economy ? 1.19 : 1) / Math.sqrt(exposure));
    const density = economy ? 1670 : pack.quality === 3 ? 3350 : pack.quality === 2 ? 3100 : 2600;
    g.instanceCount = Math.min(capacity, Math.ceil((aspect + .16) * density));
  }
  return { update };
}
