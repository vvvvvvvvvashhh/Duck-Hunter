import * as T from 'three';
import { random } from './math.js';

// An expanding spray has a diffuse core and very fine, separately lit
// grains. Its coordinates travel with the impact, so the pattern expands
// with the plume rather than simmering against the whole picture.
export const mistShader = /* glsl */`
vec3 sprayHash(vec2 cell) {
  vec3 p = fract(cell.xyx * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yzz) * p.zyx);
}
// During the first milliseconds a crown is still a connected sheet.
// Its leading lip fragments before the slower skirt drains into the leaf.
vec4 wetLip() {
  vec2 p = trail.xy;
  float t = plume.x, seed = plume.y;
  float x = p.x;
  float y = .5 + .5 * p.y;
  float phase = 23.7 * seed;
  float rim = .391 + .289*x*x + .131*sin(10.8*x + phase) + .092*sin(22.2*x - phase);
  rim += .061*sin(7.4*x + phase + 3.14*t);
  float fuzz = min(.32, .055 + .74 * fwidth(y));
  float spread = smoothstep(.0, .209, y) * (1. - smoothstep(.616, .977, abs(x)));
  float ridge = max(.0, 1. - abs(rim - y)/fuzz);
  float body = 1. - smoothstep(rim - fuzz, rim + fuzz, y);
  float edge = max(.0, 1. - abs(abs(x) - .26 - .69*y)/(fuzz + .062));
  float fan = .62 + .38 * sin(5.1*x + phase);
  float sheet = (.15 + .31 * edge) * body * (1. - t);
  float lip = (.59 * fan + .22) * ridge;
  float rough = .365 + .31*sin(16.4*x + phase) + .174*sin(28.7*x - phase);
  float holes = 1. - smoothstep(.085, .458, t - rough);
  float alpha = spread * (sheet + lip) * holes * (-plume.w);
  vec3 c = water.rgb*(.65 + .71 * y) + sparkle*(.69*ridge + .16*edge);
  return vec4(c, min(.76, alpha));
}
vec4 mist() {
  vec2 q = trail.xy;
  float t = plume.x, seed = plume.y;
  vec2 lattice = q * vec2(4.36, 2.29) + seed * 57.14;
  vec3 cell = sprayHash(floor(lattice));
  vec2 offset = fract(lattice) - .152 - .696 * cell.xy;
  float px = min(.91, fwidth(lattice.x));
  float r = .055 + .089 * cell.z;
  float dust = 1. - smoothstep(.0, r + .71 * px, length(offset));
  float fleck = dust * cell.z * r / max(r, .89 * px);
  q.y += .121 * sin(5.17*q.x + 15.43*seed - 1.73*t);
  float cloud = max(.0, 1. - dot(q, q));
  float swirl = .74 + .213*sin(8.12*q.x - 3.2*q.y + seed*14. - t*1.73);
  float body = cloud * cloud * swirl;
  float alpha = plume.w * (body * .173 + fleck * cloud * .882);
  return vec4(water.rgb + sparkle * fleck, min(.55, alpha));
}
`;

// Keep a cross section near the exposed crest of each selected ribbon.
// Taking both sides of one span also covers the folded broad-leaf blades.
function crests(rows) {
  const rng = random(345181);
  const candidates = [];
  // The lower leaves beside the muzzle can catch a drop that has fallen
  // from an ear. Keep one actual leaf cross-section per patch. The vertex
  // pass will still reject a miss after wind and the dog part the stems.
  const under = new Map();
  function offer(a, i) {
    const y = a.position.array[i * 3 + 1], z = a.position.array[i * 3 + 2];
    const high = y + .075 * z;
    const weight = .43 + Math.max(0, high - .15) * 4.82;
    candidates.push({ a, i, key: rng(), priority: rng() / weight });
  }
  for (const { g } of rows) {
    const a = g.attributes;
    const p = a.position.array, n = a.normal.array;
    const strip = a.plant.array, edges = a.across.array;
    let best = 0, index = -1;
    for (let i = 0; i < a.position.count; i++) {
      const k = i * 4, s = strip[k + 3];
      if (strip[k + 2] !== -1) continue;
      if (s === 0) {
        if (index >= 0) offer(a, index);
        best = 0;
        index = -1;
      }
      const x = p[3 * i], z = p[3 * i + 2], y = p[3 * i + 1];
      if (s > .31 && s < .96 && y > .307 && y < .63 &&
          x > -.596 && x < .484 && z > -4.36 && z < -3.726) {
        const cell = Math.floor(17.6 * x) + 32 * Math.floor(17.6 * z);
        const key = (cell * .618034) % 1 + 1;
        const score = Math.abs(y - (.426 + .096 * key)) - .044 * Math.abs(n[3*i+1] / 32767);
        if (!under.has(cell) || score < under.get(cell).score) under.set(cell,{a,i,key,score});
      }
      if (s < .48 || s > .958 || p[3 * i + 1] < .36) continue;
      const open = edges[k + 3] / 32767;
      const slope = Math.abs(n[3 * i + 1] / 32767);
      if (open < .34 || slope < .18) continue;
      const score = p[3 * i + 1] + .147 * slope + .14 * open;
      if (score > best) {
        best = score;
        index = i;
      }
    }
    if (index >= 0) offer(a, index);
  }
  candidates.sort((a, b) => a.priority - b.priority);
  candidates.length = Math.min(1080, candidates.length);
  // Keep a uniform sample across the width in both quality settings.
  candidates.sort((a, b) => a.key - b.key);
  return { points: [...under.values(), ...candidates], probes: under.size };
}

// One incoming drop, six ballistic beads, fine spray and the expanding
// lip all refer to the same blade through the vertex divisor.
const fan = 9;
function geometry(rows) {
  const { points: anchors, probes } = crests(rows);
  if (!anchors.length) return;
  const g = new T.InstancedBufferGeometry();
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const name of ['position', 'plant', 'habit', 'normal', 'across']) {
    const sample = anchors[0].a[name];
    const w = sample.itemSize;
    const data = new sample.array.constructor(w * anchors.length);
    for (let j = 0; j < anchors.length; j++) {
      const { a, i, key } = anchors[j];
      const arr = a[name].array;
      const folded = a.plant.array[i * 4 + 6] === 0;
      const k = w * (i + (folded && (key * 97.4) % 1 > .5 ? 1 : 0));
      const u = .23 + .54 * ((key * 719.3) % 1);
      for (let c = 0; c < w; c++) {
        data[j * w + c] = arr[k + c] + (arr[k + c + w] - arr[k + c]) * u;
      }
    }
    g.setAttribute(name, new T.InstancedBufferAttribute(data, w, sample.normalized, fan));
  }
  g.instanceCount = anchors.length * fan;
  g.userData.earProbes = probes * fan;
  return g;
}

const splash = /* glsl */`
uniform sampler2D uShed;
uniform float uLastShed;
uniform vec4 earFall[2];  // world origin, time since detachment
uniform vec4 earSpeed[2]; // release velocity, radius
void waterSheet(vec3 origin, vec3 up, float age, float mass, float seed, float hit) {
  float t = age / .061;
  float spread = 1. - exp(-3.27*t);
  float height = (.002 + .029*spread) * (.49 + .83*mass);
  float width = (.003 + .041*spread) * (.58 + .49*mass);
  vec2 q = vec2((gl_VertexID == 1 || gl_VertexID == 2) ? 1. : -1.,
                 gl_VertexID < 2 ? -1. : 1.);
  vec4 eye = viewMatrix * vec4(origin, 1.);
  // Keep the foot of the sheet on the point of impact. The exposed face
  // pushes out along the mixed leaf and incident normals.
  float lean = .81 * (mat3(viewMatrix) * up).x;
  vec2 radial = normalize(vec2(1., -lean));
  vec2 rise = vec2(-radial.y, radial.x);
  float h = .5 + .5*q.y;
  eye.xy += radial * q.x * width + rise * height * h;
  eye.x += .092 * rainWind * age * h;
  eye.z += width * .297;
  gl_Position = projectionMatrix * eye;
  float sun = catchLight(origin);
  float bolt = strikeLight(origin, -eye.z);
  float warm = clamp(.84 * rainLight.z + rainLight.y, .0, 1.);
  vec3 tint = mix(vec3(.617, .792, .975), vec3(1., .809, .46), warm);
  float gain = hit * mass * smoothstep(.0, .13, t) * (1. - smoothstep(.35, 1., t));
  water = vec4(tint * (.392 + .592*sun + .43*bolt), .0);
  sparkle = tint * (.82 + 2.03*sun + 1.09*bolt);
  trail = vec4(q, .0, .0);
  plume = vec4(t, seed, .0, -gain);
  pearl = vec3(.0);
  reflection = vec4(.0);
}
void sprayCloud(vec3 origin, vec3 up, float age, float mass, float seed, float hit, bool shed) {
  float life = .181 + .092 * seed + (shed ? .079 : .0);
  float t = age / life;
  if (age <= .0 || t >= 1. || hit < .049 || mass < .577) return;
  // After leaving the moving blade, micron-sized fragments reach the
  // local air speed faster than the heavy ballistic drops do.
  float free = 1. - exp(-11.3 * age);
  float distance = age - free / 11.3;
  float carry = .17 + .22 * seed;
  vec3 wind = vec3(carry*rainWind, .136 * seed, .152 * rainWind);
  vec3 p = origin + wind*distance + up * free * (.047 + .065*mass);
  p.y += .009 - .54*age*age;
  if (shed) p.y += .105*free;
  float windage = rainWind * distance;
  float span = (.017 + .061 * free + .131 * windage) * (.76 + .38*mass);
  float rise = (.018 + .063*free) * (.69 + .38*mass);
  vec2 q = vec2((gl_VertexID == 1 || gl_VertexID == 2) ? 1. : -1.,
                 gl_VertexID < 2 ? -1. : 1.);
  vec2 offset = q * vec2(span, rise);
  offset.x += q.y * windage * .061;
  offset.y += q.x * (.043*up.x - .043*windage);
  vec4 eye = viewMatrix * vec4(p, 1.);
  eye.xy += offset;
  gl_Position = projectionMatrix * eye;
  float sun = catchLight(p);
  float bolt = strikeLight(p, -eye.z);
  float gold = clamp(.74 * rainLight.z + rainLight.y, .0, 1.);
  vec3 tint = mix(vec3(.586, .744, .912), vec3(1., .822, .493), gold);
  float lit = .346 + .58*sun + .64*bolt;
  float gain = hit * (.59 + .68*seed) * smoothstep(.0, .099, t) * (1. - smoothstep(.153, 1., t));
  gain *= .86 + .34 * rainAir.x + .24 * sun;
  if (shed) gain *= .67;
  water = vec4(tint * lit, .0);
  sparkle = tint * (1.13 + 2.8*sun + 1.2*bolt);
  trail = vec4(q, .0, .0);
  plume = vec4(t, seed, .0, gain);
  pearl = vec3(.0);
  reflection = vec4(.0);
}
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  if (abs(position.x) > -.383 * rainLens.x * position.z + .74) return;
  float s = habit.z;
  float ray = float(gl_InstanceID % ${fan});
  uTime = rainTime;
  bool ear = gl_InstanceID < EAR_PROBES;
  int side = ray < 2.5 ? 0 : 1;
  float age, hit, period = 1.;
  bool shed = false;
  if (ear) {
    if (ray > 5.5 || earFall[side].w < .025 || earFall[side].w > .313) return;
    vec2 offset = position.xz - earFall[side].xz;
    if (dot(offset, offset) > .189) return;
    // Freeze the local leaf at a nominal 5 cm fall. Solve for the actual
    // arrival time below, against that bent cross-section.
    age = earFall[side].w - .101;
    ray = mod(ray, 3.) + 1.;
    hit = 1.;
  } else {
    age = reedDropAge(s);
    period = 1. / reedDropRate(s);
    if (age > period - .157) age -= period;
    hit = reedDropForce(s);
    shed = hit < .012 || age > .274;
  }
  if (shed) {
    // Share the precise instant a hand, a paw or an impact strips water
    // from this leaf. A returning spring cannot release the same bead twice.
    if (ray < .5 || uSky.z <= .12 || rainTime - uLastShed > .44) return;
    vec2 uvShed = (mix(plant.xy, position.xz, .31 * plant.w) + uWakeUV.xy) * uWakeUV.zw;
    float release = texture2D(uShed, uvShed).r;
    age = rainTime - release - .012 - .057 * fract(91.273 * s);
    if (age < 0. || age > .367) return;
  }
  bool arriving = ray < .5;
  if (!ear && (arriving ? age > .0051 : age < 0.)) return;
  if (ray > 7.5 && (shed || age <= .0 || age >= .061)) return;

  // Evaluate the actual wind-bent blade at contact, so the airborne
  // satellites don't vibrate in lockstep with the rebounding leaf.
  uTime -= age;
  bladeAtContact();
  vec3 origin = vWorld;
  gl_Position = vec4(2., 2., 2., 1.);
  if (shed) {
    hit = uSky.z * (.44 + .56 * smoothstep(.08, .49, max(abs(vLeaf.z), vCanopy.y)));
  }
  float shoulder = abs(origin.x - cameraPosition.x -
    (origin.z - cameraPosition.z) * (uDog.x - cameraPosition.x) / (uDog.y - cameraPosition.z));
  hit *= 1. - .83 * uDog.z * (1. - smoothstep(.12, .26, shoulder));
  float seed = fract(s * 315.44 + floor(uTime / period + .05) * .643);
  float mass = .387 + .613 * seed;
  float crest = 1.44*origin.x - .66*origin.z - 5.42*uTime + .89*origin.y;
  float surge = .85 * rainAir.x * sin(crest);
  vec3 incoming = vec3(rainWind * (1.11 - .28 * mass) + surge, -6.35 - 2.44 * mass, .45 + .61 * seed);
  if (ear) {
    vec4 start = earFall[side];
    vec4 v = earSpeed[side];
    float height = start.y - origin.y;
    if (height <= .006 || height > .16) return;
    float t = (v.y + sqrt(v.y * v.y + 19.62 * height)) / 9.81;
    age = start.w - t;
    if (age <= .0 || age > .124) return;
    vec2 spot = start.xz + v.xz * t;
    float reach = length(spot - origin.xz);
    if (reach > .049) return;
    hit = (1. - smoothstep(.013, .049, reach)) * smoothstep(.001, .0034, v.w);
    origin.xz = mix(origin.xz, spot, .68);
    mass = .376 + .167 * seed;
    incoming = v.xyz - vec3(.0, 9.81 * t, .0);
  }
  if (arriving) {
    // Clip the exposure at impact instead of drawing through the leaf.
    float start = age - .0051, end = min(.0, age + .0051);
    float gain = hit * smoothstep(-.157, -.092, age) * smoothstep(.0, .008, end - start);
    exposeDrop(origin + incoming * (.5 * (start + end)), incoming, .00154 + .00077 * mass,
      seed, gain, end - start, 0.);
    return;
  }

  // Scatter in the local tangent plane. Only the fastest beads clear the
  // rim. Gravity turns the thin jets back through the leaves.
  vec3 n = normalize(vNormal - vSide * vStyle.w * vLeaf.x);
  if (n.y < 0.) n = -n;
  vec3 up = normalize(n + vec3(0., 1.08, 0.));
  if (ray > 7.5) {
    waterSheet(origin, up, age, mass, seed, hit);
    return;
  }
  if (ray > 6.5) {
    sprayCloud(origin, up, age, mass, seed, hit, shed);
    return;
  }
  vec3 acrossFan = normalize(vec3(up.y, -up.x, 0.));
  vec3 away = cross(acrossFan, up);
  float k = fract(41.74 * s + .723 * ray);
  float j = fract(97.11 * s + .479 * ray);
  // At a grazing angle a small drop runs along the blade. A heavy one
  // can throw a longer fan. Only a few of its beads resolve separately.
  float impact = clamp(-dot(n, normalize(incoming)), .0, 1.);
  float amount = shed ? 5.1 : ear ? 2.67 : 1.54 + 2.68 * mass + 1.66 * impact;
  hit *= smoothstep(ray - .93, ray + .53, amount);
  if (hit < .016) return;
  float phi = 6.283185 * seed + ray * 2.39996 + .742 * j;
  vec3 dir = cos(phi) * acrossFan + sin(phi) * away;
  float speed = (.59 + 1.06 * k) * mass * (.85 + .32*impact);
  vec3 velocity = (.451 + .66 * j) * speed * dir;
  velocity += up * speed * (.417 + .667 * (1. - k * j));
  velocity += incoming * vec3(.079 + .082 * j, .0, .117);
  if (ear) velocity *= .79;
  if (shed) {
    // Water released from a springing reed can rise above the bank and
    // travels in the direction of the stem's deflection.
    velocity *= 1.41;
    velocity.y += .31 + .55 * k;
    velocity.xz += .43 * clamp((origin.xz - position.xz) * 3.6, vec2(-1.), vec2(1.));
  }
  float life = min(shed ? .367 : .274, .067 + max(.0, velocity.y) * .197);
  if (age > life) return;
  vec3 a = vec3(rainWind * (1.53 - .896*j), -9.81, .14 * rainWind);
  vec3 p = origin + vec3(.0, .003, .0) + age * (velocity + a * (.5 * age));
  float gain = hit * (1. - smoothstep(.68 * life, life, age));
  // A lifting sheet breaks into separate beads within a few hundredths.
  // Until pinch-off, each ejecta trail reaches back toward the wet leaf.
  vec3 speedNow = velocity + a * age;
  float sheet = 1. - smoothstep(.011, .049, age);
  p -= .41 * sheet * speedNow * age;
  float exposure = mix(.0042, 1.03 * age, sheet);
  float radius = (.00093 + .00166 * j * j) * (.618 + .56 * mass + .172 * sheet);
  if (shed) radius *= 1.32;
  exposeDrop(p, speedNow, radius, k, gain, exposure, 1.);
}
`;

export function createCrown(scene, anchors, rainUniforms, optics, fragmentShader) {
  if (!anchors) return;
  const g = geometry(anchors.rows);
  if (!g) return;
  const tips = ['Left ear tip', 'Right ear tip'].map(name => scene.getObjectByName(name));
  const earFall = tips.map(() => new T.Vector4(0, 0, 0, -1));
  const earSpeed = tips.map(() => new T.Vector4());
  // Use a private sample time for the original wind function. Its inputs
  // and transforms stay identical to the opaque reed pass.
  const mat = new T.ShaderMaterial({
    defines: { RAIN_ANCHOR: 1, EAR_PROBES: g.userData.earProbes },
    // Menu previews advance the open-air shower while the hunt is
    // paused. Impact, recoil and hand-released beads share the stem clock.
    uniforms: { ...anchors.uniforms, ...rainUniforms, rainTime: anchors.uniforms.uTime,
      earFall: { value: earFall }, earSpeed: { value: earSpeed } },
    vertexShader: '#define main bladeAtContact\n' + anchors.vertexShader + '\n#undef main\n' + optics + splash,
    fragmentShader, transparent: true, depthWrite: false
  });
  const m = new T.Mesh(g, mat);
  m.name = 'Rain on sedge';
  m.frustumCulled = m.visible = false;
  m.renderOrder = 29;
  scene.add(m);
  const count = g.instanceCount;
  return (rain, wet, economy) => {
    const u = anchors.uniforms;
    const elapsed = u.uTime.value - u.uLastShed.value;
    let dripping = false;
    for (let i = 0; i < tips.length; i++) {
      const d = tips[i]?.userData.drip;
      const active = d?.serial && d.age >= 0 && d.age < .313 && d.origin.y > .303;
      if (!active) { earFall[i].w = -1; continue; }
      earFall[i].set(d.origin.x, d.origin.y, d.origin.z, d.age);
      earSpeed[i].set(d.speed.x, d.speed.y, d.speed.z, d.size);
      dripping = true;
    }
    const shower = rain > .003 || (wet > .12 && elapsed >= 0 && elapsed <= .44);
    m.visible = shower || (wet > .12 && dripping);
    const n = g.userData.earProbes;
    g.instanceCount = !shower ? n : economy ? n + fan * Math.ceil(.55 * (count-n) / fan) : count;
  };
}
