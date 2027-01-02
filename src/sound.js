// All signal sources, including the calls and reflections, are made here.
// Samples are made once and re-used. The render loop only steers the weather.
const SR = 32000;
// The DSP is self-contained so a short-lived worker can run the same
// code as the synchronous path without a bundle, network or external file.
function signals(SR) {
  const T = 2 * Math.PI;
  const count = sec => Math.round(sec * SR);
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
  const samples = sec => new Float32Array(count(sec));

  function noiseSource(seed) {
    let n = seed | 1;
    return () => {
      n ^= n << 13;
      n ^= n >>> 17;
      n ^= n << 5;
      return n / 2147483648;
    };
  }

  // Band-pass with a known RMS for white excitation. Keeps the relative
  // strength of the air, wood and metal layers independent of bandwidth.
  function coefficients(hz, width) {
    const w = T * hz / SR;
    const alpha = Math.sin(w) * width / (2 * hz);
    const a = 2 * Math.cos(w) / (1 + alpha), b = (alpha - 1) / (1 + alpha);
    const g = Math.sqrt(3 * alpha / (1 + alpha));
    return [a, b, g];
  }
  function band(hz, width) {
    const [a, b, g] = coefficients(hz, width);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return x => {
      const y = g * (x - x2) + a * y1 + b * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      return y;
    };
  }

  // Gains are specified by the loudest 16 ms of the sound, then the peaks
  // are gently rounded. A very sharp latch should never dwarf the gun report.
  function finish(out, level, ceiling) {
    let energy = 1e-10;
    for (let i = 0; i < out.length; i += 256) {
      let s = 0;
      for (let j = i, end = Math.min(i + 512, out.length); j < end; j++) s += out[j] * out[j];
      energy = Math.max(s, energy);
    }
    const scale = level * Math.sqrt(512 / energy) / ceiling;
    for (let i = 0; i < out.length; i++) {
      const release = Math.min(1, (out.length - 1 - i) / 256);
      out[i] = ceiling * Math.tanh(scale * out[i]) * release;
    }
    return out;
  }

  function formant(f, width) {
    let a, b, g, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return (x, shift, i) => {
      if ((i & 15) === 0) {
        const w = T * (f + shift) / SR;
        const d = Math.sin(w) * width / (2 * (f + shift));
        a = 2 * Math.cos(w) / (1 + d);
        b = (d - 1) / (1 + d);
        g = d / (1 + d);
      }
      const y = (x - x2) * g + a * y1 + b * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      return y;
    };
  }

  // Put short gestures in a stereo field before the game's screen pan.
  // The sign of the timing difference follows the sound across the head.
  function place(ears, sample, at, gain, from, to = from) {
    const start = count(at);
    const n = Math.min(sample.length, ears[0].length - start - 21);
    for (let i = 0; i < n; i++) {
      const pan = from + (to - from) * i / n;
      const d = 10 * (1 + pan), whole = Math.floor(d), part = d - whole;
      const l = start + i + whole, r = start + i + 20 - whole;
      const v = gain * sample[i], left = v * Math.sqrt(.5 - .45 * pan), right = v * Math.sqrt(.5 + .45 * pan);
      ears[0][l] += left * (1 - part);
      ears[0][l + 1] += left * part;
      ears[1][r] += right * (1 - part);
      ears[1][r - 1] += right * part;
    }
  }

  // A drop excites a short bending mode of a leaf, with a much faster
  // spray of high frequencies on contact. Small grains also form the
  // texture of rain on the crop. Wrap their tails at the loop boundary.
  function drop(buf, at, size, level, rnd, grain = false) {
    const hz = (grain ? 5460 - 4150 * size : 1640 - 1090 * size) * (1 + .26 * rnd());
    const length = count(grain ? .0036 + .0082 * size : .018 + .046 * size);
    const w = T * hz / SR, b = 2 * Math.cos(w), fall = Math.exp(-5.8 / length);
    let y1 = 0, y2 = -Math.sin(w), previous = 0, film = 0, gain = level;
    const attack = grain ? 5 : 12 + 17 * size;
    // A film of water on a larger blade absorbs the sharpest part of
    // the contact. The returning bend is noisy, with a damped low mode.
    const softness = (grain ? .91 : .78) - .4 * size;
    const bend = (grain ? .39 : .188) + .241 * size;
    for (let j = 0, i = at; j < length; j++, i++) {
      if (i >= buf.length) {
        if (!grain) break;
        i = 0;
      }
      const y = b * y1 - y2, x = rnd();
      film += softness * (x - film);
      const edge = film + (x - previous) * (.22 - .16 * size) * (1 - j / length);
      buf[i] += (edge + y * bend) * gain * Math.min(1, j / attack);
      previous = x; y2 = y1; y1 = y; gain *= fall;
    }
  }

  // Two unrelated textures, each played at independent rates and offsets
  // on the two sides of the field. The low wash can arrive before the first
  // drops hit the leaves at the listener's feet.
  function* rainTexture(near, rnd) {
    const out = samples(near ? 3.673 : 4.079);
    const low = band(near ? 1430 : 532, near ? 1360 : 677);
    const high = band(near ? 3990 : 1826, near ? 3810 : 2055);
    const overlap = count(.028);
    for (let i = 0; i < out.length + overlap; i++) {
      if (i && !(i & 32767)) yield;
      const x = rnd();
      const v = near ? .041 * low(x) + .055 * high(x) : .69 * low(x) + .49 * high(x);
      if (i < out.length) out[i] = v * Math.min(1, i / overlap);
      else out[i - out.length] += v * (1 - (i - out.length) / overlap);
    }
    if (near) {
      for (let k = 0; k < 2153; k++) {
        if (!(k & 511)) yield;
        const size = (.5 + .5 * rnd()) ** 1.65;
        const at = Math.floor((.5 + .5 * rnd()) * out.length);
        drop(out, at, size, (.27 + .68 * size) * (.81 + .54 * rnd()), rnd, true);
        if (size > .78) {
          drop(out, (at + count(.014 + .012 * rnd())) % out.length, size * .47, .391, rnd, true);
        }
      }
    }
    yield;
    let energy = 0;
    for (const v of out) energy += v * v;
    const gain = (near ? .012 : .014) * Math.sqrt(out.length / energy);
    for (let i = 0; i < out.length; i++) out[i] = .116 * Math.tanh(gain * out[i] / .116);
    return out;
  }

  // Thunder is heard after the game has already accounted for the travel
  // time. The first edge is distant and soft. Successive portions of the
  // channel arrive from different directions, fading into a low wide roll.
  // Half the synthesis rate is enough for its air-filtered spectrum.
  function* thunder(variation, rnd) {
    const rate = SR / 2, length = Math.round(rate * (variation ? 5.31 : 4.94));
    const ears = [new Float32Array(length), new Float32Array(length)];
    const direction = variation ? -1 : 1;
    function wave(at, rise, decay, center, width, amount, pan) {
      const [a,b,g] = coefficients(center * 2, width * 2);
      const start = Math.round(at * rate);
      const n = Math.min(Math.round((rise + 6.1 * decay) * rate), length - start - 12);
      const up = Math.max(1, Math.round(rise * rate));
      const shift = Math.round(pan * 5 * direction);
      const left = Math.sqrt(.5 - .44 * pan * direction), right = Math.sqrt(.5 + .44 * pan * direction);
      const fall = Math.exp(-1 / (decay * rate));
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0, irregular = 0, strength = amount;
      for (let i = 0; i < n; i++) {
        const x = rnd(), y = g * (x - x2) + a * y1 + b * y2;
        x2 = x1; x1 = x; y2 = y1; y1 = y;
        irregular += .0031 * (rnd() - irregular);
        const envelope = i < up ? amount * i / up : (strength *= fall);
        const pressure = y * envelope * (1 + 6.3 * irregular);
        ears[0][start + i + 5 + shift] += left * pressure;
        ears[1][start + i + 5 - shift] += right * pressure;
      }
    }
    wave(.001, .029, .117, 608, 637, .249, -.11);
    wave(.023, .016, .081, 1190, 1083, .113, -.14);
    wave(.031, .041, .21, 291, 276, .51, -.03);
    wave(.048, .059, .34, 133, 129, .813, -.17);
    yield;
    wave(.062, .108, .471, 77, 56, .939, .046);
    wave(.101, .174, .694, 47, 43, .779, .17);
    yield;
    // The reflections from the ground and the opposite bank run under
    // the shorter cracks. The far end of the discharge arrives last.
    wave(.213, .373, 1.057, 99, 86, .429, -.64);
    yield;
    wave(.313, .461, .953, 65, 58, .46, .716);
    yield;
    let next = .172;
    for (let k = 0; k < 10; k++) {
      const t = next + .037 * rnd(), pan = .76 * rnd();
      const amplitude = (.78 + .32 * rnd()) * Math.exp(-t / 1.53);
      const attack = .032 + .073 * t;
      wave(t, attack, .186 + .059 * t, 211 + rnd() * 97, 184, .493 * amplitude, pan);
      wave(t + .023, attack * 1.21, .39 + .081 * t, 82 + 23 * rnd(), 62, .85 * amplitude, pan * .69);
      if (k < 4) wave(t + .014, .019, .101, 579 + 231 * rnd(), 556, .186 * amplitude, pan);
      next += (.153 + .049 * k) * (1 + .611 * rnd());
      yield;
    }
    // The last branch can sound well after the first, with less high
    // frequency energy as its acoustic path lengthens across the field.
    const fork = variation ? 1.154 : .713;
    wave(fork, .071, .158, 345, 268, .221, .42);
    wave(fork + .074, .134, .277, 147, 113, .357, .29);
    wave(fork + .197, .209, .453, 68, 54, .46, -.31);
    yield;
    finish(ears[0], .125, .363);
    yield;
    finish(ears[1], .125, .363);
    return ears;
  }

  function foley(name, variation) {
    const task = synthesize(name, variation);
    let result;
    do { result = task.next(); } while (!result.done);
    return result.value;
  }

  // The worker drains each task immediately. If it is unavailable, the
  // idle scheduler can pause a long synthesis between independent passes.
  function* synthesize(name, variation) {
    let seed = 0xd318a447 ^ ((variation + 17) * 0x127215) ^ name.charCodeAt(0);
    if (['runstep', 'take', 'present', 'shake', 'covey'].includes(name)) seed ^= name.charCodeAt(2) << 15;
    const rnd = noiseSource(seed);
    if (name === 'thunder') return yield* thunder(variation, rnd);
    if (name === 'rainWash' || name === 'rainLeaves') return [yield* rainTexture(name === 'rainLeaves', rnd)];
    let out;
    // A noise burst through a resonating cavity. Times are in seconds.
    function burst(at, hz, width, rise, decay, gain) {
      const [a, b, g] = coefficients(hz, width);
      const start = count(at), up = count(rise), end = Math.min(out.length, start + up + count(decay * 6));
      const fall = Math.exp(-1 / (decay * SR));
      let weight = gain, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = start; i < end; i++) {
        const j = i - start;
        const x = rnd(), y = g * (x - x2) + a * y1 + b * y2;
        x2 = x1; x1 = x; y2 = y1; y1 = y;
        if (j < up) out[i] += gain * (j / up) * y;
        else { out[i] += weight * y; weight *= fall; }
      }
    }

    // The hinge, brass rim and stock excite different sets of short modes.
    // Every small collision at the breech also transmits into the wood.
    const wood = [154, 226, 354, 508, 646, 1171, 1700];
    const steel = [1283, 1896, 2975, 3540, 4150, 4890, 6580, 7853];
    const brass = [941, 1531, 2478, 3136, 4160, 4980, 6211, 7530];
    function strike(at, modes, pitch, decay, gain) {
      const start = count(at), end = Math.min(out.length, start + count(decay * 6));
      for (let k = 0; k < modes.length; k++) {
        const w = T * modes[k] * pitch * (1 + rnd() * .009) / SR;
        const r = Math.exp(-(1 + k * .13 + .21 * rnd()) / (decay * SR));
        const a = 2 * Math.cos(w) * r, b = -r * r;
        let y1 = 0, y2 = Math.sin(w) * gain * (1 + .25 * rnd()) / (1 + k * .24);
        for (let i = start; i < end; i++) {
          const y = a * y1 + b * y2;
          out[i] += y;
          y2 = y1; y1 = y;
        }
      }
    }
    function clack(at, level, pitch = 1, body = .6, material = steel) {
      strike(at, material, pitch, .014, level * .386);
      strike(at + .0005, wood, .96, .015, level * body * .37);
      burst(at, 4020 * pitch, 4200, .00014, .0028, level * .90);
      burst(at + .00065, 889, 1140, .00027, .005, level * .62);
      burst(at, 213, 248, .00042, .011, body * level * .60);
    }

    if (name === 'shot') {
      out = samples(.32);
      clack(0, .13, .93, 1);
      // A very short positive pressure front and a longer rarefaction.
      // The later, turbulent part of the blast is progressively darker.
      const offset = count(.003), scale = 1 / count(.00152 + .00012 * rnd());
      for (let i = 0; i < count(.016); i++) {
        const x = i * scale;
        out[i + offset] += 3.4 * (1 - x) * Math.exp(-x) * Math.min(1, i / 4);
      }
      burst(.003,  5200, 6000, .00018, .0086, 1.55);
      burst(.0033, 1830, 2090, .00028, .018, 1.32);
      burst(.0036,  603,  657, .00061, .021, 1.19);
      burst(.0039,  227,  305, .00112, .031, 1.18);
      burst(.0042,  103,   86, .00209, .054, 1.08);
      burst(.0101,   58,   65, .005, .076, .65);
      burst(.012,   320,  480, .003, .036, .55);
      burst(.006,  3890, 3750, .00038, .017, .76);
      burst(.019,  1420, 1540, .0016, .038, .62);
      burst(.034,  3150, 3800, .00062, .018, .36);
      burst(.042,   445,  383, .0024, .035, .22);
      clack(.041, .16, .81, 1.2);
      yield;
      return yield* report(finish(out, .51, .94), rnd);
    }
    if (name === 'open') {
      out = samples(.35);
      clack(.001, 1.04, 1.15);
      strike(.003, steel, 1.05, .018, .251);
      clack(.013, .52, .98);
      clack(.041, .84, .77, 1.68);
      burst(.034, 1043, 1370, .031, .063, .16);
      burst(.057, 3246, 2890, .026, .040, .18);
      for (let i = 0; i < 13; i++) clack(.048 + i * .0068 + .0022 * rnd(), .053 + .029 * rnd(), 1 - .024 * i);
      clack(.141, .94, .71, 1.83);
      clack(.149, .63, .98, .61, brass);
      clack(.172, .34, 1.37, .39, brass);
      strike(.144, steel, .93, .032, .207);
      strike(.173, brass, 1.29, .027, .176);
      strike(.199, brass, 1.37, .024, .088);
      return [finish(out, .155, .49)];
    }
    if (name === 'shell') {
      out = samples(.31);
      clack(.002, .55, .83, .4, brass);
      clack(.011, .25, 1.07, .48, brass);
      burst(.009, 2374, 2620, .026, .038, .214);
      burst(.014, 735, 866, .027, .051, .23);
      for (let i = 0; i < 9; i++) {
        const f = .043 + .006 * i + .002 * rnd();
        burst(f, 2230 - i * 91, 1660, .001, .003, .12);
      }
      const t = .103 + .009 * rnd();
      clack(t, 1, 1.12, .73, brass);
      clack(t + .0062, .59, .84, 1.52);
      strike(t + .006, brass, 1.06, .018, .16);
      strike(t + .012, steel, 1.18, .024, .136);
      clack(t + .029, .18, 1.15);
      return [finish(out, .126, .41)];
    }
    if (name === 'close') {
      out = samples(.28);
      burst(0, 533, 618, .047, .011, .093);
      clack(.011, .155, .73, 1.14);
      clack(.033, .22, 1.13);
      clack(.049, .85, .67, 2.05);
      clack(.0538, 1.19, .93, 1.55);
      strike(.055, wood, .88, .024, .45);
      clack(.0715, .94, 1.16, .7);
      strike(.072, steel, .902, .023, .221);
      clack(.087, .16, .94);
      return [finish(out, .20, .55)];
    }

    // Dry, individually moving leaves. Longer sweeps lean down into the
    // stalks, the short upstrokes are mostly air around the feather tips.
    function leaves(at, span, n, gain) {
      for (let k = 0; k < n; k++) {
        const u = (rnd() + 1) * .5;
        const level = gain * (.6 + .4 * rnd()) * (1 - u * .88);
        const hz = 4010 + 2550 * rnd();
        burst(at + u * span, hz, hz * .79, .0039 + .0032 * rnd(), .009 + .007 * rnd(), level);
      }
    }

    // A few brittle contacts inside a wider brush of leaves. Much shorter
    // than the noise swells, the clicks give a footfall a sense of scale.
    function husks(at, span, number, power) {
      for (let i = 0; i < number; i++) {
        const u = .5 + .5 * rnd(), onset = at + span * u;
        const f = 3850 + 2260 * rnd();
        const a = power * (.62 + .38 * rnd()) * (1 - u * .69);
        burst(onset, f, f * .55, .00021, .00179 + .00104 * rnd(), a);
        if (i % 4 === 1) burst(onset + .0027, f * .78, f * .65, .00022, .00145, a * .48);
      }
    }

    // A seed bounces on a blade instead of making one wet, noisy splash.
    // The second, smaller impact excites the same two short bending modes.
    function seedFall(at, power) {
      const tone = 4820 + 1740 * rnd();
      for (const ratio of [1, 1.53]) {
        const w = T * tone * ratio / SR, start = count(at);
        const r = Math.exp(-1 / (SR * (.00089 + .00032 * rnd())));
        const a = 2 * Math.cos(w) * r, b = -r * r;
        let y1 = 0, y2 = Math.sin(w) * power / ratio;
        for (let i = start; i < start + 162 && i < out.length; i++) {
          const y = a * y1 + b * y2;
          out[i] += y;
          y2 = y1; y1 = y;
        }
      }
      burst(at, tone, 3250, .00012, .00109, power * .67);
      burst(at + .0049 + .0031 * rnd(), tone, 1260, .00017, .00082, power * .38);
    }

    // The small, wet sounds of lips and nostrils. Each has a brief moving
    // cavity resonance and a dry edge. They should barely clear the breath.
    function lip(at, volume, pitch = 1) {
      const start = count(at), len = count(.011 + .004 * rnd());
      let phase = 0;
      const low = 770 + 280 * rnd(), high = 2040 + 510 * rnd();
      for (let j = 0; j < len && start + j < out.length; j++) {
        const u = j / len;
        phase += T / SR * pitch * (low + high * (1 - u) ** 6 + 131 * rnd());
        out[start+j] += Math.sin(phase) * volume * Math.min(1, 36 * u) * (1 - u) ** 5;
      }
      burst(at, 2970 * pitch, 3390, .00018, .00174, volume * .76);
    }

    // Air through a moving muzzle. The intake narrows and cuts off quickly.
    // A dog carrying a bird vents through the nose, with the palate briefly
    // fluttering against the airflow. A pant has a wider, lower resonance.
    function breath(at, duration, volume, mode) {
      const start = count(at), n = count(duration);
      const inhale = mode === 'in', pant = mode === 'open', nose = mode === 'snort';
      const first = formant(pant ? 311 : 392, pant ? 325 : 247);
      const second = formant(pant ? 838 : 924, 312);
      const third = formant(pant ? 1731 : 1951, pant ? 710 : 611);
      const air = band(3980 + 700 * rnd(), 2780);
      const drift = .96 + rnd() * .093;
      let irregular = 0, rumble = 0, phase = .5, period = 79, colored = 0, gap = .43;
      for (let i = 0; i < n && start + i < out.length; i++) {
        const u = i / n, open = (inhale ? u : 1 - u) * drift;
        const env = Math.min(1, u * (inhale ? 3.8 : nose ? 6.5 : 4.16), (1 - u) * (inhale ? 9 : 3.4));
        const power = env * (inhale ? .22 + .88 * u : .18 + .93 * (1 - u) ** 1.47);
        irregular += .014 * (rnd() - irregular);
        phase += period / SR;
        if (phase >= 1) {
          phase--;
          period = (inhale ? 42 + 50 * u : 91 - 48 * u) * (1 + .38 * rnd());
          gap = .51 + .13 * rnd();
        }
        const pulse = phase < gap ? Math.sin(phase * Math.PI / gap) : 0;
        const gate = (nose ? .64 + .82 * pulse : .82 + .37 * pulse) * (1 + irregular * 3.15);
        const white = rnd();
        colored += .161 * (white - colored);
        const x = .24 * white + .76 * colored, low = first(x, 274 * open, i);
        rumble += .062 * (low - rumble);
        const y = low * 4.5 + second(x, 544 * open, i) * 3.13
          + third(x, 643 * open, i) * (inhale ? 2.23 : 1.36)
          + air(white) * (inhale ? .133 : .085) + rumble * (nose ? 2.41 : 1.55);
        out[start+i] += volume * power * gate * y;
      }
    }

    // Closed-jaw, low chest and nasal effort. The pressure falters near
    // the end, when the sound changes from voiced to a short rush of air.
    function murmur(at, duration, volume, pitch = 1) {
      const start = count(at), n = count(duration);
      const body = formant(231 * pitch, 157), nose = formant(583 * pitch, 164), top = formant(1185, 395);
      const base = 143 + 22 * rnd(), lift = 43 + 21 * rnd();
      let phase = .64, period = 1, pulse = .81, flutter = 0;
      for (let i = 0; i < n && start + i < out.length; i++) {
        const u = i / n, open = Math.sin(Math.PI * u);
        const f = base + lift * Math.sin(Math.PI * (u * 1.12 + .065)) + 7 * Math.sin(19 * u);
        phase += f * pitch * period / SR;
        if (phase > 1) {
          phase--;
          period = 1 + rnd() * (.047 + .134 * u);
          pulse = .76 + .35 * rnd();
        }
        flutter += .13 * (rnd() - flutter);
        const gap = .43 + .21 * open;
        const x = (phase < gap ? Math.sin(T * phase / gap) * pulse : 0) + flutter * (.8 + 1.14 * u);
        const y = body(x, 97 * open, i) * 1.34 + nose(x, 124 * open, i) * .87
          + top(x, 219 * open, i) * .52;
        out[start+i] += volume * y * open * (1.35 - .65 * u);
      }
    }

    if (name === 'whistle') {
      // One short breath to call the hound. A noisy start gives way to
      // stable oscillation as the lips narrow, then the jet loses pressure.
      out = samples(.511);
      const duration = [.321, .369, .297][variation];
      const air = band(1769, 1140), lipNoise = band(3471, 2670);
      const bottom = 1190 + 93 * rnd(), rise = [639, 516, 471][variation] + 58 * rnd();
      const apex = [.34, .47, .26][variation], release = [.583, .527, .701][variation];
      let phase = 0, drift = 0;
      for (let i = 0; i < count(duration); i++) {
        const t = i / SR, u = t / duration;
        const lift = Math.min(1, (u + .022) / apex);
        const fall = Math.max(0, (u - release) / (1 - release));
        const pressure = Math.min(1, u * 4.4, (1 - u) * 4.74);
        drift += .013 * (rnd() - drift);
        const hz = bottom + rise * (lift * (2 - lift) - (.79 + .136 * variation) * fall * fall)
          + 101 * drift + 16 * Math.sin(31 * t);
        phase += T * (hz + 22 * rnd()) / SR;
        const tone = Math.sin(phase) + .077 * Math.sin(phase * 2) + .027 * Math.sin(phase * 3);
        const airFlow = air(rnd()) * (.31 - pressure * .17) + lipNoise(rnd()) * .074;
        out[count(.021) + i] += pressure * (tone * pressure * (.91 + .84 * drift) + airFlow);
      }
      burst(0, 1060, 1130, .017, .038, .157);
      burst(.007, 3140, 2440, .023, .037, .097);
      burst(duration - .024, 1244, 1407, .018, .042, .146);
      return [finish(out, .077, .211)];
    }
    if (name === 'wetShake') {
      const ears = [samples(.971), samples(.971)];
      const dir = variation ? -1 : 1;
      // Crouch, then the head snaps first. Shoulder motion trails by 58 ms.
      out = samples(.208);
      burst(.001, 291, 393, .046, .056, .339);
      leaves(.006, .099, 12, .116);
      place(ears, out, 0, .61, dir * .11, -dir * .25);
      // The coat keeps moving between ear flaps. The wet undercoat
      // makes a lower swish, the surface hairs let go of the water first.
      out = samples(.653);
      burst(.062, 518, 747, .167, .208, .231);
      burst(.074, 1632, 1687, .122, .154, .217);
      burst(.083, 3380, 3180, .093, .123, .128);
      place(ears, out, 0, .88, -dir * .14, dir * .16);
      for (let k = 0; k < 6; k++) {
        if (k) yield;
        const turn = .092 + k * .45 / 5.3 + (k ? .0031 * rnd() : 0);
        const side = dir * (k % 2 ? 1 : -1), power = [.8,1,.86,.62,.48,.237][k];
        const flap = .027 + .009 * rnd(), pull = .79 + .212 * rnd();
        out = samples(.218);
        burst(0, 847 + 157 * rnd(), 1017, .021, .024, .29);
        burst(flap - .007, 225 + 53 * rnd(), 247, .009, .019, .39 * pull);
        burst(flap, 591 + 166 * rnd(), 617, .003, .011, .43 * pull);
        burst(flap + .006, 1690 + 575 * rnd(), 1570, .002, .014, .28 * pull);
        burst(.058, 309, 347, .017, .027, .239);
        burst(.059, 994, 1131, .023, .033, .157);
        lip(flap + .004, .294, .59 + .13 * rnd());
        place(ears, out, turn, power, side * .31, -side * .72);
        // Spray first follows the fur, then separates and falls onto stalks.
        for (let lane = 0; lane < 3; lane++) {
          out = samples(.318);
          const offset = .023 + lane * .029;
          for (let j = 0; j < 15; j++) {
            const time = .071 + .069 * rnd();
            drop(out, count(time), .47 + .43 * rnd(), .342 + .209 * rnd(), rnd, true);
          }
          drop(out, count(.178 + .107 * rnd()), .61 + .314 * rnd(), .431 + .206 * rnd(), rnd);
          place(ears, out, turn + offset, power, side * (.38 + .26 * lane), side * .82);
        }
      }
      out = samples(.365);
      burst(0, 371, 428, .013, .031, .199);
      burst(.064, 597, 749, .007, .019, .101);
      for (let i = 0; i < 14; i++) drop(out, count(.129 + .115 * rnd()), .53, .166, rnd, true);
      drop(out, count(.218 + .049 * rnd()), .667, .196, rnd);
      place(ears, out, .583, .88, -.29 * dir, dir * .35);
      return ears.map(ear => finish(ear, .071, .205));
    }
    if (name === 'leafTap') {
      out = samples(.177);
      const t = .007 + .005 * rnd(), size = .49 + .43 * rnd();
      drop(out, count(t), size, 1, rnd);
      burst(t, 800 - 347 * size, 619, .0013, .013, .236);
      burst(t + .0016, 2641, 2970, .00091, .0058, .238);
      burst(t + .0061, 1540 - 751 * size, 1196, .004, .017, .084 + .041 * rnd());
      for (let i = 0; i < 4; i++) {
        drop(out, count(t + .016 + .014 * rnd()), .63 * size, .278 + .133 * rnd(), rnd, true);
      }
      if (variation % 2) drop(out, count(t + .071 + .042 * rnd()), .82 * size, .341, rnd);
      return [finish(out, .035, .124)];
    }
    if (name === 'drip') {
      // Larger drops draining off a wet stem after the shower.
      out = samples(.296);
      const t = .013 + .009 * rnd();
      const size = [.91, .711, .62][variation];
      drop(out, count(t), size, .621, rnd);
      burst(t, 633 - 247 * size, 486, .0021, .017, .221);
      burst(t, 1590, 1820, .0014, .0076, .29);
      burst(t + .009, 1247, 1791, .014, .023, .087);
      for (let i = 0; i < 5; i++) {
        drop(out, count(t + .022 + .018 * rnd()), .39 + .29 * rnd(), .264 + .12 * rnd(), rnd, true);
      }
      if (variation !== 1) {
        const hz = 1350 + 511 * rnd();
        let phase = 0;
        for (let i = 0; i < count(.028); i++) {
          const u = i / count(.028);
          phase += T * hz * (1 + 1.24 * u) / SR;
          out[count(t + .004) + i] += .34 * Math.sin(phase) * Math.min(1, u * 20) * (1 - u) ** 6;
        }
      }
      if (variation !== 2) drop(out, count(t + .117 + .071 * rnd()), .547, .189, rnd);
      return [finish(out, .025, .097)];
    }
    if (name === 'butterfly') {
      // Three strokes as the butterfly lifts off and banks away from
      // the hand. The return stroke is a lighter rasp of folded scales.
      out = samples(.437);
      for (let j = 0; j < 3; j++) {
        const t = [.026, .171, .301][j] + .007 * rnd();
        const power = [.86, 1, .56][j] * (.88 + .119 * rnd());
        const center = 1660 + 346 * rnd();
        burst(t, center, 1569, .008, .011, .46 * power);
        burst(t + .004, 3930, 3190, .004, .009, .415 * power);
        burst(t + .012, 2320, 1960, .003, .006, .32 * power);
        burst(t + .018, 6150, 2970, .002, .005, .23 * power);
        burst(t + .057, 3160, 2680, .009, .011, .205 * power);
        leaves(t + .021, .027, 5, .149 * power);
      }
      return [finish(out, .052, .162)];
    }
    if (name === 'buzz') {
      // Wing covers part first, then the flight wings unfold. Each stroke
      // has a strong downstroke and a softer return through the air. The
      // buzz loses its papery edge as the insect moves off the lens.
      out = samples(.434);
      burst(.001, 2290, 2670, .00091, .0034, .093);
      burst(.006, 3826, 3020, .00122, .0057, .116);
      burst(.017, 1580, 1740, .00231, .0064, .108);
      const wing = band(1760, 1410), shell = band(740, 477), air = band(3950, 2685);
      const base = 104 + 9 * rnd(), a = count(.016);
      let cycle = 0, jitter = 0, pressure = .91;
      for (let i = a; i < out.length; i++) {
        const u = (i - a) / (out.length - a);
        const lift = Math.min(1, 6.7 * u), distance = 1 - u;
        const rate = base * (.734 + .393 * lift - .16 * u + .063 * Math.sin(14 * u) + jitter);
        cycle += rate / SR;
        if (cycle >= 1) {
          cycle--;
          jitter = .049 * rnd(); pressure = .84 + .16 * rnd();
        }
        const phase = T * cycle;
        const down = Math.max(0, 1 - Math.abs(cycle - .184) * 5.6);
        const up = Math.max(0, 1 - Math.abs(cycle - .669) * 4.74);
        const flap = pressure * (down + .58 * up);
        const flutter = .194 * Math.sin(2 * phase) + .221 * Math.sin(3 * phase)
          + .244 * Math.sin(5 * phase) + .139 * Math.sin(7 * phase) + .093 * Math.sin(9 * phase);
        const texture = .34 * shell(rnd()) + distance * (.49 * wing(rnd()) + .142 * air(rnd()));
        out[i] += Math.min(1, u * 19) * distance * (1 + .66 * u) * (flutter * lift * pressure + (.041 + flap) * texture);
      }
      return [finish(out, .034, .119)];
    }
    if (name === 'gust' || name === 'squallGust') {
      // A short gust commanded by the player passes much nearer the ear
      // than the broader, slower wind that precedes a storm.
      const close = name === 'gust';
      out = samples(close ? 1.658 : 2.29);
      const ground = band(102, 112), canopy = formant(277, 488), edge = formant(1083, 1370);
      const crest = (close ? .276 : .31) + .058 * rnd();
      let eddy = 0;
      for (let i = 0; i < out.length; i++) {
        const u = i / out.length;
        if (i && !(i & 16383)) yield;
        const v = u < crest ? u / crest : (1 - u) / (1 - crest);
        const strength = v * v * (3 - 2 * v);
        eddy += .0019 * (rnd() - eddy);
        out[i] = strength * (1 + 4.73 * eddy) * ((close ? .56 : .58) * ground(rnd())
          + (close ? 2.73 : 3.1) * canopy(rnd(), (close ? 273 : 463) * strength, i)
          + (close ? 1.71 : 1.33) * edge(rnd(), 1330 * strength, i));
      }
      if (close) {
        burst(.013, 142, 171, .171, .227, .411);
        burst(.047, 524, 787, .169, .129, .504);
        burst(.196, 1250, 1632, .188, .203, .362);
        for (let k = 0; k < 13; k++) {
          const at = .052 + k * .102 + .041 * rnd();
          const strength = Math.min(1, .38 + .25 * k) * (1 - k / 16) * (.96 + .279 * rnd());
          leaves(at, .153, 15, .61 * strength);
          husks(at, .137, 13, .362 * strength);
          burst(at, 1554 + 592 * rnd(), 764, .017, .042, .36 * strength);
          yield;
        }
        return [finish(out, .053, .182)];
      }
      for (let k = 0; k < 8; k++) {
        const at = .467 + k * .156 + .081 * rnd();
        leaves(at, .187, 11, .36 - k * .024);
        husks(at, .224, 7, .19);
        yield;
      }
      return [finish(out, .024, .091)];
    }
    if (name === 'dusk') {
      // An uneven buzz from the field margin. The wing strokes come in
      // waves, and neighbouring insects do not share a single pulse rate.
      out = samples(2.086);
      for (let layer = 0; layer < 2; layer++) {
        const hz = 4210 + 1182 * layer + 427 * rnd();
        const air = band(hz, 286 + 174 * layer);
        const rate = 39 + 12 * layer + 7 * rnd();
        const a = count(.137 + .123 * rnd());
        const n = count(1.49 + .293 * rnd());
        let phase = 0, buzz = 0, drift = 0, jitter = 1;
        for (let i = 0; i < n; i++) {
          const u = i / n;
          if (i && !(i & 8191)) yield;
          drift += .0041 * (rnd() - drift);
          buzz += rate * jitter * (.95 + .164 * u) / SR;
          if (buzz > 1) { buzz--; jitter = 1 + .22 * rnd(); }
          phase += T * (hz + 197 * rnd() + 413 * drift) / SR;
          const p = Math.sin(Math.PI * buzz);
          const pulse = .36 + .54 * p * p * p;
          const body = Math.sin(Math.PI * u) * (.71 + .17 * Math.sin(28 * u) + drift * 1.19);
          out[a+i] += body * pulse * (.44 * Math.sin(phase) + .74 * air(rnd()));
        }
      }
      return [finish(out, .0064, .022)];
    }
    if (name === 'marginBird') {
      out = samples(1.304);
      if (variation === 0) {
        chirp(out, .011, .116, 1460, 1183, 1322, .28, .63, rnd);
        chirp(out, .169, .196, 1389, 1638, 1171, .34, .86, rnd);
        chirp(out, .632, .143, 1590, 1676, 1373, .14, .47, rnd);
      } else if (variation === 1) {
        chirp(out, .007, .189, 2216, 2369, 2017, .27, .71, rnd);
        for (let j = 0; j < 8; j++) {
          const t = .314 + j * .057 + .007 * rnd();
          chirp(out, t, .046, 1980 - 26 * j, 2208, 1854 - 34 * j, .73, .531 - .041 * j, rnd);
        }
      } else {
        chirp(out, .014, .223, 1734, 1382, 1648, .28, .75, rnd);
        chirp(out, .338, .096, 1826, 2040, 1793, .64, .44, rnd);
        chirp(out, .49, .12, 2087, 2010, 1761, .57, .49, rnd);
        chirp(out, .884, .186, 1620, 1308, 1489, .28, .34, rnd);
      }
      return [finish(out, .012, .031)];
    }

    if (name === 'runstep') {
      out = samples(.247);
      const first = .009 + .003 * rnd(), second = first + .029 + .016 * rnd();
      const weight = variation % 2 ? .83 : 1.14;
      // A pad compresses the ground, the toes meet it a little later.
      // Only the lighter tips of the grass move when the paw lifts again.
      burst(0, 1750, 2010, first, .018, .185);
      burst(first, 143 * weight, 155, .0064, .029, .85);
      burst(first + .0016, 357, 387, .0041, .017, .48);
      burst(first, 897, 1011, .0033, .015, .29);
      burst(second, 175 * weight, 200, .0048, .022, .46 + .22 * rnd());
      burst(second + .001, 662, 845, .0031, .017, .29);
      burst(second + .002, 2327, 2525, .0088, .023, .173);
      leaves(first, .077, 14, .185);
      husks(first + .002, .043, 11, .211);
      leaves(.073 + .019 * rnd(), .063, 10, .159);
      husks(.098, .088, 7, .144);
      return [finish(out, .073, .226)];
    }
    if (name === 'take') {
      out = samples(.386);
      const jaw = .026 + .007 * rnd();
      // The mouth closes in the first 60 ms of the catch. The noisy part
      // precedes the gun lock and subsides by the first return stride.
      burst(.001, 508, 621, .022, .048, .41);
      burst(.003, 2149, 2020, .013, .031, .22);
      leaves(.002, .072, 18, .185);
      breath(.001, jaw + .019, .56, 'in');
      burst(jaw, 206, 172, .007, .029, .71);
      burst(jaw, 643, 688, .0024, .015, .59);
      burst(jaw + .009, 1199, 1080, .0034, .011, .39);
      lip(jaw + .002, 1.21, .76);
      lip(jaw + .018, .91, 1.11);
      husks(jaw, .052, 18, .25);
      murmur(jaw + .005, .101, .69, .94);
      burst(jaw + .048, 1181, 1198, .046, .051, .19);
      leaves(jaw + .054, .137, 28, .146);
      leaves(jaw + .155, .126, 12, .079);
      return [finish(out, .125, .372)];
    }
    if (name === 'present') {
      out = samples(.931);
      const length = [.168, .214, .139][variation] + .014 * rnd();
      const puff = [.113, .155, .096][variation];
      breath(.002, .068, .221, 'in');
      lip(.037, .111, 1.13);
      murmur(.022, length, .69, [1.24, 1.11, 1.34][variation]);
      breath(.026, length + .051, .404, 'closed');
      breath(puff, .214 + .035 * rnd(), .694, 'snort');
      lip(puff + .039, .217, .84);
      lip(puff + .09, .107, 1.2);
      leaves(puff + .026, .164, 11, .048);
      // The small forward offer at the end has a quieter second breath.
      if (variation === 2) murmur(.569, .111, .242, 1.09);
      if (variation !== 1) breath(.559, .109, .204, 'in');
      breath(.662, .186, variation === 1 ? .283 : .195, 'closed');
      lip(.681, .091, 1.04);
      return [finish(out, .096, .299)];
    }
    if (name === 'shake') {
      const ears = [samples(.596), samples(.596)];
      const direction = variation % 2 ? -1 : 1;
      // The retriever makes one quick head turn and a smaller correction.
      // The ears lag each reversal. Seeds continue to fall as he holds still.
      for (let k = 0; k < 3; k++) {
        const side = direction * (k % 2 ? -1 : 1), strength = [1, .58, .15][k];
        const snap = .031 + .004 * rnd();
        out = samples(.202);
        burst(0, 683 + 164 * rnd(), 805, .026, .034, .47);
        burst(.005, 1947, 2010, .026, .033, .37);
        burst(snap, 193 + 43 * rnd(), 219, .0049, .015, .44);
        burst(snap + .006, 740, 810, .0028, .011, .43);
        burst(snap + .011, 1792, 1850, .0039, .01, .193);
        leaves(.012, .078, 25, .268);
        husks(.023, .098, 9, .213);
        place(ears, out, .001 + k * .112, strength, side * .54, -side * .84);
      }
      for (let i = 0; i < 5; i++) {
        out = samples(.278);
        for (let j = 0; j < 7; j++) seedFall(.107 + .101 * rnd(), .43 + .27 * rnd());
        place(ears, out, .066 + i * .068, .91 - .132 * i, rnd() * .88, rnd() * .88);
      }
      return ears.map(ch => finish(ch, .049, .161));
    }
    if (name === 'covey') {
      const ears = [samples(1.79), samples(1.79)];
      // The first birds leave together. Those behind them start later,
      // making several shorter, lighter strokes as the flock disperses.
      for (let j = 0; j < 7; j++) {
        const side = j % 2 ? -1 : 1;
        // Flight starts after 62–110 ms. At the tree line the wing sound
        // travels another 11–12 metres to the listener.
        const start = .122 + j * .039 + rnd() * .022;
        out = samples(.825);
        burst(0, 1213, 1418, .014, .039, .42);
        leaves(.014, .127, 14, .18);
        let at = .026;
        const rate = .125 + .013 * rnd();
        for (let k = 0; k < 5; k++) {
          const power = (.89 - k * .149) * (.91 + .24 * rnd());
          burst(at, 536 + 108 * rnd(), 577, .011, .013, .51 * power);
          burst(at + .002, 1507, 1412, .009, .011, .45 * power);
          burst(at + .007, 3245, 3730, .0046, .009, .211 * power);
          at += rate * (1 + .041 * k);
        }
        place(ears, out, start, .86 - .064 * j, .35 * rnd(), side * (.69 + .22 * rnd()));
        yield;
      }
      // Calls reach the listener after the powder report and the first
      // rush of wings. Each bird has its own timing, contour and direction.
      for (let k = 0; k < 5; k++) {
        out = samples(.65);
        const f = [2640, 3257, 2090, 2819, 2264][k] + 351 * rnd();
        const t = [.227, .341, .515, .773, 1.151][k] + .043 * rnd();
        if (k === 0 || k === 3) {
          chirp(out, .003, .087, f * .75, f * 1.06, f * 1.13, .73, .43, rnd);
          chirp(out, .097 + .028 * rnd(), .071, f, f * 1.02, f * .92, .79, .41, rnd);
          if (k === 3) chirp(out, .223, .094, f * .99, f * 1.03, f * .94, .87, .344, rnd);
        } else if (k === 1) {
          chirp(out, .031, .142, f * 1.04, f * 1.08, f * .87, .92, .317, rnd);
        } else {
          chirp(out, .002, .146, f * .96, f * .84, f * .91, 1.07, .45, rnd);
          if (k === 2) chirp(out, .191, .106, f, f * .92, f * .84, .93, .351, rnd);
        }
        place(ears, out, t, .93 - k * .083, .51 * rnd(), .84 * rnd());
      }
      return ears.map(ch => finish(ch, .041, .131));
    }
    if (name === 'hit') {
      out = samples(.38);
      // This cue is fired on the same tick as the trigger. Leave enough
      // time for the sound to travel, and for the near report to clear.
      const t = .055;
      burst(t, 228, 248, .001, .024, 1);
      burst(t, 805, 1052, .002, .019, .84);
      burst(t, 3240, 3850, .0008, .011, .72);
      burst(t + .025, 535, 640, .005, .028, .47);
      burst(t + .031, 1740, 1970, .007, .017, .44);
      leaves(t + .003, .143, 47, .45);
      leaves(t + .074, .126, 13, .29);
      return [finish(out, .184, .47)];
    }
    if (name === 'flutter') {
      out = samples(.202);
      // Air accelerates across the leading edge, then bleeds back through
      // the separated primaries on the quieter recovery stroke.
      const air = formant(97, 143), vane = formant(450, 390), hiss = formant(1481, 1160);
      const turn = .107 + .007 * rnd();
      let rough = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / SR, push = t < turn;
        const u = push ? t / turn : (t - turn) / (.202 - turn);
        const speed = Math.sin(Math.PI * u);
        rough += .024 * (rnd() - rough);
        const x = rnd(), flow = air(x, speed * 94, i) * 8.15
          + vane(x, speed * 478, i) * 4.13 + hiss(x, speed * 1368, i) * 1.63;
        out[i] = flow * speed * speed * (push ? 1.14 - .39 * u : .294) * (1 + 1.37 * rough);
      }
      leaves(.023, .067, 13, .183);
      husks(.055, .059, 7, .112);
      leaves(.111, .057, 6, .112);
      return [finish(out, .038, .124)];
    }
    if (name === 'rustle') {
      out = samples(.747);
      const sweep = .062 + .026 * rnd();
      burst(.003, 174, 208, sweep, .056, .28);
      burst(.004, 720, 840, sweep, .084, .61);
      burst(.016, 2660, 2550, sweep, .072, .41);
      burst(.117, 1116, 1310, .043, .078, .37);
      leaves(.018, .123, 18, .25);
      leaves(sweep, .188, 47, .41);
      leaves(.148, .303, 57, .26);
      leaves(.318, .229, 23, .125);
      for (let i = 0; i < 16; i++) {
        const start = .225 + rnd() * .157;
        burst(start, 1930 + 900 * rnd(), 2290, .0007, .0034, (.49 - start) * (.65 + .45 * rnd()));
      }
      return [finish(out, .064, .216)];
    }
    if (name === 'grass') {
      out = samples(1.51);
      const gust = .18 + .09 * rnd();
      burst(.004, 873 + 236 * rnd(), 977, gust, .24, .16);
      burst(.015, 2208, 2281, gust + .13, .26, .14);
      for (let j = 0; j < 7; j++) {
        const at = .145 * j + .064 * (rnd() + 1);
        const weight = Math.sin((j + .81) * Math.PI / 7.82) * (.93 + .52 * rnd());
        burst(at, 1520 + 510 * rnd(), 1730, .061, .074, .26 * weight);
        burst(at, 3890 + 960 * rnd(), 2940, .067, .055, .225 * weight);
        leaves(at + .034, .149, 11, .27 * weight);
        husks(at + .057, .21, 10, .24 * weight);
        yield;
      }
      return [finish(out, .022, .068)];
    }
    if (name === 'sniff') {
      out = samples(.411);
      const t = .146 + .026 * rnd();
      breath(.003, .079 + .014 * rnd(), .77, 'in');
      lip(.073, .17);
      breath(t, .111 + .018 * rnd(), .84, 'in');
      lip(t + .088, .27, .87);
      breath(t + .114, .117, .27, 'closed');
      return [finish(out, .051, .156)];
    }
    if (name === 'pant') {
      out = samples(.485);
      const t = .247 + .026 * rnd();
      breath(0, .172, .97, 'open');
      murmur(.023, .119, .154);
      lip(.063, .126);
      breath(.127, .114, .39, 'in');
      breath(t, .189, .73, 'open');
      lip(t + .02, .102, .81);
      return [finish(out, .054, .157)];
    }
    if (name === 'quack' || name === 'bark') return [voice(name === 'bark', variation, rnd)];
    if (name === 'bird' || name === 'cricket') return [fieldCall(name === 'bird', variation, rnd)];
  }

  // Treelines at increasing distances. Reflect the actual pressure wave
  // through successively darker filters. Each path reaches the two ears at
  // slightly different times. Doing this once costs no convolution at runtime.
  function* report(direct, rnd) {
    const ears = [samples(1.83), samples(1.83)];
    const far = direct.slice();
    for (const ear of ears) for (let i = 0; i < direct.length; i++) ear[i] = .707 * direct[i];
    for (const [at, spread, pan, gain, countPaths, hz] of [
      [.011, .007, -.14, .135, 3, 8300],
      [.034, .026, -.51, .26, 5, 7100],
      [.087, .041, .71, .32, 7, 5700],
      [.162, .052, -.66, .393, 8, 4900],
      [.246, .091, .31, .225, 9, 4200],
      [.372, .114, -.31, .205, 11, 3900],
      [.564, .188, .63, .152, 13, 3600],
      [.786, .218, -.55, .096, 15, 3400],
      [1.048, .314, .21, .052, 17, 2800],
      [1.319, .274, -.23, .026, 19, 2400],
    ]) {
      let y = 0;
      const f = 1 - Math.exp(-T * hz / SR);
      for (let i = 0; i < far.length; i++) far[i] = y += f * (far[i] - y);
      for (let j = 0; j < countPaths; j++) {
        if (!(j % 6)) yield;
        const u = (j + .5 + .45 * rnd()) / countPaths;
        const onset = at + spread * u;
        const dir = clamp(pan + .47 * rnd(), -.95, .95);
        const a = (j && rnd() < 0 ? -1 : 1) * (1.02 - .54 * u) * gain / Math.sqrt(countPaths);
        for (const sign of [-1, 1]) {
          const ear = ears[sign < 0 ? 0 : 1];
          const start = count(onset - .00031 * sign * dir);
          const scale = a * Math.sqrt(.5 + .41 * sign * dir);
          // The pressure tail has already dispersed by the next cluster.
          const n = Math.min(far.length, count(.182));
          for (let i = 0; i < n; i++) ear[start + i] += far[i] * scale;
        }
      }
    }
    return ears;
  }

  // Source/filter voice model. The animal changes its vocal tract during
  // each call. Jitter is per pulse, so harmonics wander together; the end of
  // the call breaks into irregular, breathier pulses as air pressure falls.
  function voice(dog, variation, rnd) {
    // Distinct articulations, not one recording transposed up and down.
    // The last two duck calls have the drake's quieter, breathier quality.
    const shapes = dog ? [
      [.249, [169,394,447,406,354,284,220,183,153,136,124], [0,.86,1,.87,.75,.62,.42,.29,.154,.061,0]],
      [.196, [203,428,487,452,396,363,313,254,197,175,165], [0,.77,.95,1,.83,.56,.32,.206,.102,.041,0]],
      [.306, [143,324,403,392,348,290,252,216,188,162,138], [0,.86,1,.79,.65,.51,.48,.29,.189,.079,0]],
      [.232, [154,351,422,459,398,334,276,226,205,185,144], [0,.96,1,.78,.67,.57,.46,.365,.215,.061,0]],
    ] : [
      [.315, [232,364,391,367,353,337,319,302,276,212,154], [0,.69,1,.92,.87,.78,.69,.51,.32,.072,0]],
      [.249, [221,363,416,392,361,342,319,298,273,236,186], [0,.63,.93,1,.88,.75,.64,.44,.18,.071,0]],
      [.337, [206,298,349,345,336,315,293,281,258,213,171], [0,.65,.92,1,.86,.66,.61,.54,.34,.148,0]],
      [.286, [197,292,327,311,284,292,281,265,244,201,149], [0,.59,1,.87,.75,.68,.57,.51,.32,.152,0]],
    ];
    const [duration, pitch, envelope] = shapes[variation];
    const n = count(duration), out = samples(duration + .061);
    const drake = !dog && variation >= 2;
    const [one, two, three, four] = dog
      ? [formant(352, 313), formant(912, 386), formant(2193, 578), formant(3518, 864)]
      : [formant(521, 242), formant(963, 254), formant(1690, 408), formant(2690, 543)];
    const throat = band(dog ? 576 : 938, dog ? 541 : 811);
    const air = band(dog ? 2164 : 3150, 2480);
    const roughness = (dog ? [.38,.29,.49,.34] : [.265,.31,.45,.56])[variation];
    const effort = dog ? .88 + .08 * rnd() : .92 + .09 * rnd();
    const turn = (dog ? .25 : .42) + .11 * rnd();
    let phase = .28, sub = .71, jitter = 1, intensity = .76, cycle = 0, aspiration = 0;
    let breath = 0, drift = 0, closure = 0;
    function pulse(p, width, close) {
      return p < width ? Math.sin(Math.PI * p / width)
        : p < width + close ? -(.94 * width / close) * Math.sin(Math.PI * (p - width) / close) : 0;
    }
    for (let i = 0; i < out.length; i++) {
      const u = Math.min(.999999, i / n), p = u * 10, h = Math.floor(p), v = p - h;
      const env = Math.max(0, envelope[h] + (envelope[h + 1] - envelope[h]) * v);
      const unvoiced = i < n ? Math.min(1, (1 - u) * 1.43, u * 15) : 0;
      const t = i / SR, pressure = env ** .72;
      const start = Math.min(1, u / turn), stop = Math.max(0, (u - turn) / (1 - turn));
      const open = effort * start * (2 - start) * (1 - stop ** 1.56);
      const rough = roughness + .57 * (1 - pressure);
      // Slightly unstable vibration and changing closure time link pitch,
      // air leakage and brightness throughout each effort.
      drift += .0087 * (rnd() - drift);
      const f = (pitch[h] + (pitch[h + 1] - pitch[h]) * v)
        * (1 + .19 * drift + .017 * Math.sin(T * 23 * t));
      phase += f * jitter / SR;
      sub += f * (dog ? .507 + .023 * Math.sin(18 * u) : .958 + .046 * Math.sin(16 * u)) / SR;
      if (sub >= 1) sub--;
      if (phase >= 1) {
        phase--;
        jitter = 1 + rnd() * rough * (dog ? .246 : .156);
        intensity = (1 + rnd() * rough * .64) * ((cycle++ & 1) ? 1 - rough * .66 : 1);
        closure = .016 * rnd();
      }
      const width = .289 + .071 * pressure;
      const close = (dog ? .097 : .062) + .042 * (1 - pressure) + closure;
      const main = pulse(phase, width, close) * intensity;
      const second = pulse(sub, .306, .113) * (dog ? .61 : .28);
      aspiration += .43 * (rnd() - aspiration);
      const rasp = (.52 + 1.32 * rough) * (.49 + .57 * Math.abs(main));
      const x = (main + second + aspiration * rasp) * pressure;
      const hiss = air(rnd()), rumble = throat(rnd());
      const body = dog
        ? 1.49 * one(x, 353 * open, i) + .79 * two(x, 336 * open, i)
          + .42 * three(x, 307 * open, i) + .16 * four(x, 216 * open, i)
        : .73 * one(x, 236 * open, i) + 1.29 * two(x, 317 * open, i)
          + .71 * three(x, 499 * open, i) + .36 * four(x, 510 * open, i);
      const mouth = dog ? .185 * rumble + .117 * hiss : .093 * rumble + .136 * hiss;
      const turbulence = (drake ? .73 : .42) + .49 * rough;
      breath += .0017 * (unvoiced - breath);
      out[i] = body * (.58 + .42 * env) + mouth * turbulence * breath;
    }
    return finish(out, dog ? .189 : drake ? .107 : .129, dog ? .463 : .327);
  }

  // One syrinx fold dominates, with a rougher partial, a tiny breath of
  // air and an uneven trill. Short alarm calls break up more than birdsong.
  function chirp(out, at, length, start, mid, end, rough, strength, rnd) {
    const a = count(at), n = Math.min(count(length), out.length - a);
    const center = .41 + .17 * rnd(), trill = 32 + 12 * rnd();
    const noise = band(mid, mid * .19);
    let p = rnd() * Math.PI, split = .63, variation = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n, t = i / SR;
      const v = u < center ? u / center : (u - center) / (1 - center);
      const from = u < center ? start : mid, to = u < center ? mid : end;
      const f = from + (to - from) * v * (2 - v);
      variation += .055 * (rnd() - variation);
      const vibrato = Math.sin(T * trill * t * (.84 + .19 * u) + variation * .38);
      p += T / SR * (f + rough * (245 * variation + 151 * vibrato));
      split += T / SR * f * (1.91 + .083 * u);
      const env = Math.min(1, i / 297, (n - i) / 859) * (.98 - .37 * u);
      const tone = Math.sin(p) + .106 * Math.sin(2 * p) + rough * .17 * Math.sin(split);
      out[a+i] += env * strength * ((.91 + .52 * rough * vibrato) * tone
        + (.057 + .20 * rough) * noise(rnd()));
    }
  }

  // Short, non-periodic calls in the distance. These are generated as
  // independent gestures so they don't repeat with the wind bed.
  function fieldCall(bird, variation, rnd) {
    const out = samples(1.22);
    function sweep(at, dur, start, mid, end, vibrato, strength) {
      chirp(out, at, dur, start, (start + 2 * mid + end) * .25, end, vibrato / 152, strength, rnd);
    }
    if (bird) {
      if (variation === 0) {
        sweep(0, .169, 1938, 3610, 2310, 34, .92);
        sweep(.214, .086, 2485, 2770, 1571, 49, .74);
        sweep(.393, .213, 2143, 2630, 1588, 111, .65);
      } else if (variation === 1) {
        sweep(0, .094, 2844, 3320, 2176, 48, .9);
        sweep(.13, .059, 2611, 2708, 2290, 34, .71);
        for (let k = 0; k < 6; k++) {
          sweep(.29 + .051 * k, .045, 2791 - 60 * k, 2477, 2350 - k * 69, 104, .58 - .059 * k);
        }
      } else if (variation === 2) {
        sweep(0, .183, 1621, 1080, 2190, 19, .65);
        sweep(.382, .172, 1721, 1136, 2251, 28, .77);
        sweep(.67, .123, 2371, 2204, 1544, 56, .48);
      } else {
        sweep(.004, .24, 2047, 2954, 2260, 47, .71);
        sweep(.392, .08, 2461, 3187, 2093, 36, .63);
        sweep(.477, .102, 2134, 2841, 2166, 81, .56);
        sweep(.68, .173, 2189, 2536, 1652, 105, .51);
      }
    } else {
      const center = 4320 + variation * 477 + rnd() * 222;
      const narrow = band(center, 184);
      let p = 0;
      for (let k = 0; k < 4; k++) {
        const start = count(.292 * k + .048 * (rnd() + 1));
        const rate = 43 + rnd() * 11, power = .82 + rnd() * .18;
        const length = count(.118 + .03 * rnd());
        for (let j = 0; j < length; j++) {
          p += T * (center + rnd() * 173) / SR;
          const envelope = power * Math.sin(Math.PI * j / length) * (.54 + .44 * Math.cos(T * rate * j / SR));
          out[start + j] = envelope * (Math.sin(p) + .37 * narrow(rnd()));
        }
      }
    }
    return finish(out, bird ? .014 : .0057, bird ? .038 : .019);
  }
  return { foley, synthesize, noiseSource, T, count, clamp };
}
const { foley, synthesize, noiseSource, T, count, clamp } = signals(SR);

function position(ctx, pan) {
  if (!ctx.createStereoPanner) return ctx.createGain();
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  return p;
}

// Smooth irregular wind packets move towards screen right, in the same
// direction as the reed tops. The treeline responds first, the close grasses
// bend later and shed short, brighter wisps of air as they recover.
function makeField(ctx, air, insects) {
  const white = ctx.createBuffer(1, count(3.12), SR);
  const data = white.getChannelData(0), rnd = noiseSource(0x72b5a9c1);
  for (let i = 0; i < data.length; i++) data[i] = rnd();
  const layers = [];
  for (const [hz, width, side, floor, gust, velocity, lag] of [
    [144, 163, .56, .0029, .0083, .34, .58],
    [487, 574, .73, .00194, .0058, .59, .26],
    [2010, 2017, .84, .00048, .00337, 1.16, .13],
    [4610, 448, .86, .00081, .00012, 1.89, .17],
  ]) {
    for (const dir of [-1, 1]) {
      const src = ctx.createBufferSource(), shape = ctx.createBiquadFilter(), volume = ctx.createGain();
      src.buffer = white;
      src.loop = true;
      src.playbackRate.value = .86 + .106 * rnd();
      const f = hz * (1 + .08 * rnd());
      shape.type = 'bandpass';
      shape.frequency.value = f;
      shape.Q.value = hz / width;
      const d = Math.sin(T * f / ctx.sampleRate) / (2 * shape.Q.value);
      const norm = Math.sqrt(3 * (1 + d) / d * SR / ctx.sampleRate * src.playbackRate.value);
      volume.gain.value = 0;
      const chirring = hz > 4000;
      src.connect(shape).connect(volume).connect(position(ctx, side * dir)).connect(chirring ? insects : air);
      src.start(0, 1.5 + rnd());
      layers.push({ volume, shape, f, norm, floor, gust, dir, velocity, lag, chirring, phase: 19 * rnd() });
    }
  }
  function packet(x) {
    const i = Math.floor(x), u = x - i;
    const a = Math.sin(i * 37.09 + 12.23) * 4593.44;
    const b = Math.sin((i + 1) * 37.09 + 12.23) * 4593.44;
    const start = 2 * (a - Math.floor(a)) - 1, end = 2 * (b - Math.floor(b)) - 1;
    return start + (end - start) * u * u * (3 - 2 * u);
  }
  return (time, wind, sky = { rain: 0, wet: 0, gold: 0, squall: 0 }) => {
    const now = ctx.currentTime;
    const { rain, wet, gold, squall } = sky;
    for (const layer of layers) {
      const { volume, shape, f, norm, floor, gust, dir, velocity, lag, phase, chirring } = layer;
      const offset = time - dir * .41 - .33 * velocity;
      const wave = packet(.68 * offset) + .49 * packet(1.67 * offset + 8.3);
      const local = packet(offset * velocity + phase) + .47 * packet(2.62 * velocity * offset + phase);
      const pressure = Math.max(.05, wind * (1 + .24 * wave + .15 * local));
      // The global wind already includes the squall. Water on the leaves
      // damps their dry upper rustle while the deeper gust passes through.
      const shade = (1 - .14 * gold) * (1 - .14 * rain) * (f > 1000 ? 1 - .32 * wet : 1);
      const amplitude = chirring ? (floor * (1 + .44 * local) + gust) * (1 + .49 * gold)
        : (floor + gust * pressure) * (1 + .16 * local) * shade;
      volume.gain.setTargetAtTime(norm * amplitude, now, lag);
      const speed = chirring ? 1 + .017 * local : .84 + .27 * pressure + .088 * local - .073 * wet + .071 * squall;
      shape.frequency.setTargetAtTime(f * speed, now, lag * .83);
    }
  };
}

// No extra looping sources run in clear weather. At the leading edge of
// a shower the distant canopy to the left is already hissing, while the
// grass nearby remains dry. The right edge recedes last.
function precipitation(ctx, air, take, ready) {
  let layers;
  function start() {
    layers = [];
    for (const near of [false, true]) {
      const buffer = take(near ? 'rainLeaves' : 'rainWash');
      for (const side of [-1, 1]) {
        const src = ctx.createBufferSource(), level = ctx.createGain();
        const rate = (near ? .969 : .943) + side * (near ? .083 : .051);
        src.buffer = buffer;
        src.loop = true;
        src.playbackRate.value = rate;
        level.gain.value = 0;
        const p = position(ctx, side * (near ? .89 : .78));
        src.connect(level).connect(p).connect(air);
        src.onended = () => { src.disconnect(); level.disconnect(); p.disconnect(); };
        src.start(ctx.currentTime, (side > 0 ? 1.296 : .107) + (near ? .692 : 0));
        layers.push({src, level, near, side, rate});
      }
    }
  }
  return (time, sky) => {
    const { rain, wet, overcast, squall, rainbow } = sky;
    // Dew and a little cloud at sunset do not by themselves imply rain.
    const arrival = Math.sqrt(overcast) * Math.max(0, 1.16 * squall - .16) * (1 - wet) * (1 - .51 * rain);
    const departure = wet * (1 - rain) * (Math.max(0, .65 * overcast - .07) + .136 * rainbow);
    const now = ctx.currentTime;
    if (rain + arrival + departure < (layers ? .015 : .031)) {
      if (layers) {
        for (const {src, level} of layers) {
          level.gain.setTargetAtTime(0, now, .076);
          src.stop(now + .537);
        }
        layers = null;
      }
      return;
    }
    if (!layers) {
      if (!ready('rainWash') || !ready('rainLeaves')) return;
      start();
    }
    for (const {src, level, near, side, rate} of layers) {
      const offset = time - .48 * side;
      const eddy = .076 * Math.sin(offset * 3.31) + .046 * Math.sin(offset * 1.13);
      const front = side < 0 ? arrival * 1.312 : arrival * .092 + .756 * departure;
      const distant = .849 * rain ** .79 + front;
      const close = 1.21 * rain ** 1.16 * (1 - side * arrival * .56);
      const target = (near ? close : distant) * (1 + eddy);
      level.gain.setTargetAtTime(target, now, near ? .149 : side < 0 ? .286 : .529);
      src.playbackRate.setTargetAtTime(rate * (1 + eddy * .28 + .044 * squall), now, .41);
    }
  };
}

// A shared, sparse outdoor impulse. Individual early reflections off stalks
// give way to a wider, darker bank of trees. All animals inhabit this same
// space. The shotgun uses its own much longer pressure response above.
function outdoorReflections(ctx, mix) {
  const near = ctx.createGain(), far = ctx.createGain();
  near.gain.value = .48;
  far.gain.value = 1;
  const hz = ctx.sampleRate;
  const ir = ctx.createBuffer(2, Math.ceil(.366 * hz), hz);
  const rnd = noiseSource(0x755ce671);
  for (const [at, spread, center, level, n, cutoff] of [
    [.008, .007, -.36, .095, 4, 6600],
    [.017, .011, .45, .088, 5, 4850],
    [.033, .031, -.59, .113, 18, 4600],
    [.071, .054, .67, .143, 25, 3410],
    [.128, .063, -.58, .102, 31, 3080],
    [.198, .069, .24, .071, 38, 2500],
    [.248, .103, -.19, .048, 57, 2200],
  ]) {
    const r = Math.exp(-T * cutoff / hz);
    for (let k = 0; k < n; k++) {
      const t = at + spread * (k + .5 + .5 * rnd()) / n;
      const pan = clamp(center + .6 * rnd(), -.95, .95);
      const weight = (1 - r) * (rnd() < 0 ? -1 : 1) * level / Math.sqrt(n);
      for (const dir of [-1, 1]) {
        const x = ir.getChannelData(dir < 0 ? 0 : 1);
        const start = Math.round(hz * (t - dir * .00031 * pan));
        let amplitude = weight * Math.sqrt(.5 + .42 * dir * pan);
        for (let i = start; i < start + 33; i++) { x[i] += amplitude; amplitude *= r; }
      }
    }
  }
  const tail = ctx.createConvolver();
  tail.normalize = false;
  tail.buffer = ir;
  near.connect(far).connect(tail).connect(mix);
  return {near, far};
}

// The dry path stays at unity in normal play. Fade in a progressively
// narrower sound field for slow motion, upstream of the peak limiter.
// Keep the pitch of individual calls and the timing of the gun lock.
function slowMotion(ctx, source, target) {
  const direct = ctx.createGain();
  source.connect(direct).connect(target);
  const high = Math.min(19000, .436 * ctx.sampleRate), low = Math.min(2650, high * .72);
  let tone, filtered, previous = 0, retireAt = Infinity;
  return rate => {
    const amount = rate >= .997 ? 0 : (1 - rate) / .75;
    if (!amount && !filtered) return;
    const now = ctx.currentTime;
    if (!amount && !previous) {
      if (now >= retireAt) {
        source.disconnect(tone);
        tone.disconnect();
        filtered.disconnect();
        tone = filtered = null;
        direct.gain.setValueAtTime(1, now);
      }
      return;
    }
    if (amount && Math.abs(amount - previous) < .003) return;
    if (!filtered) {
      tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = high;
      tone.Q.value = -3.6;
      filtered = ctx.createGain();
      filtered.gain.value = 0;
      source.connect(tone).connect(filtered).connect(target);
    }
    const blend = .96 * Math.min(1, amount * 2.8);
    tone.frequency.setTargetAtTime(high * (low / high) ** amount, now, .028);
    direct.gain.setTargetAtTime(1 - blend, now, .022);
    filtered.gain.setTargetAtTime(blend, now, .022);
    previous = amount;
    retireAt = amount ? Infinity : now + .217;
  };
}

// Number of alternate takes, then playback-rate spread, per event.
const TAKES = {
  shot: [2, .035], hit: [2, .071], whistle: [3, .037], covey: [2, .089],
  flutter: [3, .149], quack: [4, .055], rustle: [3, .154],
  gust: [2, .033], buzz: [3, .113], butterfly: [2, .061],
  rainWash: [1, 0], rainLeaves: [1, 0], squallGust: [2, .138],
  runstep: [6, .091], open: [1, .043], shell: [2, .065], close: [1, .041],
  take: [3, .072], present: [3, .068], shake: [2, .067],
  bark: [4, .052], sniff: [3, .099], pant: [3, .097],
  bird: [4, .139], cricket: [3, .114], grass: [3, .207],
  wetShake: [2, .032], thunder: [2, .062], leafTap: [5, .237], drip: [3, .163],
  dusk: [3, .081], marginBird: [3, .118],
};

function prepare(bank, first) {
  // The opening duck can be shot immediately. Make the first instance of
  // each cue available before spending time on any alternative take.
  const queue = [], alternates = [];
  for (const [name, [n]] of Object.entries(TAKES)) {
    bank[name] = Array(n);
    queue.push([name, first[name]]);
    for (let k = 0; k < n; k++) if (k !== first[name]) alternates.push([name, k]);
  }
  queue.push(...alternates);

  // Restrictive browser policies may disable blob workers. In that case,
  // generate one take at a time between frames. Missing takes also work
  // immediately if the player fires as soon as the scene opens.
  let pending;
  function next(deadline) {
    const [name, k] = queue[0];
    if (!bank[name][k]) {
      pending ??= synthesize(name, k);
      const stop = performance.now() + Math.max(1, Math.min(6, (deadline?.timeRemaining() ?? 8) - 2));
      do {
        const result = pending.next();
        if (result.done) {
          bank[name][k] = result.value;
          break;
        }
      } while (performance.now() < stop);
    }
    if (bank[name][k]) {
      pending = null;
      queue.shift();
    }
    if (queue.length) defer();
  }
  function defer() {
    if (globalThis.requestIdleCallback) requestIdleCallback(next, { timeout: 135 });
    else setTimeout(next, 27);
  }
  let url, worker;
  function finish() {
    if (worker) worker.terminate();
    if (url) URL.revokeObjectURL(url);
  }
  try {
    const program = 'const {foley}=(' + signals.toString() + ')(' + SR + ');' +
      'self.onmessage = ({data}) => {for(const [name,k] of data){' +
      'const channels = foley(name,k); self.postMessage([name,k,channels],channels.map(c=>c.buffer));}}';
    url = URL.createObjectURL(new Blob([program], { type: 'text/javascript' }));
    worker = new Worker(url);
    let remaining = queue.length;
    worker.onmessage = ({ data: [name, k, take] }) => {
      if (!bank[name][k]) bank[name][k] = take;
      if (!--remaining) finish();
    };
    worker.onerror = () => { finish(); defer(); };
    worker.postMessage(queue);
  } catch {
    finish(); defer();
  }
}

export function createSound() {
  let ctx, mix, master, field, rainField, echoes, air, insects, wildlife, breech, sleepTimer;
  let motion, rate = 1;
  let paused = false, muted = false, wind = .55, lastUpdate = -1;
  let lastOffer = -1;
  let birdTime = 1.72, insectTime = 3.34, rustleTime = 2.36;
  let gustTime = 0, leafTime = 0, dripTime = .8, duskTime = .39, replyTime = Infinity, replyPan = .27;
  let previousSquall = 0, recovering = false;
  const sky = {rain:0, wet:0, gold:0, squall:0, gust:0, overcast:0, sun:1, sunbreak:0, rainbow:0};
  const bank = Object.create(null), last = Object.create(null), active = new Set();
  // Per-cue random streams keep a particular dog's steps and calls identical
  // in a recording even if a stray background bird was heard one frame later.
  const meadow = noiseSource(0x974bd82), shower = noiseSource(0x968a71a), evening = noiseSource(0x2c7fac4);
  const random = Object.create(null), first = Object.create(null);
  for (const name of Object.keys(TAKES)) {
    let seed = 372791;
    for (const letter of name) seed = Math.imul(seed, 127) + letter.charCodeAt(0);
    random[name] = noiseSource(seed);
    first[name] = Math.floor((.5 + .5 * random[name]()) * TAKES[name][0]);
  }
  prepare(bank, first);

  // The live wind is audible immediately, even on a cold launch directly
  // into rain. Let heavy background layers fade in as the worker delivers
  // them. The offline clock can advance independently of worker progress.
  const ready = name => !!bank[name][first[name]] || !!ctx.startRendering;

  function take(name) {
    const options = bank[name];
    let k = last[name] === undefined ? first[name] : Math.floor((.5 + .5 * random[name]()) * options.length);
    if (last[name] === k) k = (k + 1) % options.length;
    last[name] = k;
    let sound = options[k] || foley(name, k);
    if (Array.isArray(sound)) {
      const buf = ctx.createBuffer(sound.length, sound[0].length, name === 'thunder' ? SR / 2 : SR);
      for (let i = 0; i < sound.length; i++) buf.copyToChannel(sound[i], i);
      sound = options[k] = buf;
    }
    return sound;
  }

  function wake() {
    if (ctx.state !== 'running') return ctx.resume().catch(() => {});
  }
  function prepareDevice(){
    if(ctx||muted)return;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if(!AC)return;
    try{
      // The graph stays disconnected until the first user gesture.
      ctx=new AC({latencyHint:'interactive'});
      if(ctx.state==='running')ctx.suspend().catch(()=>{});
    }catch{}
  }
  function unlock() {
    if (master) {
      if (!muted && !paused) return wake();
      return;
    }
    if (!ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      try { ctx = new AC({ latencyHint: 'interactive' }); }
      catch { return; }
    }
    // A passive pointer entry may warm up the device before Chrome permits
    // playback. Wait for the next unlock instead of queueing an entire
    // demo flight at audio time zero.
    if (ctx.state === 'suspended' && globalThis.navigator?.userActivation?.hasBeenActive === false) return;
    mix = ctx.createBiquadFilter();
    mix.type = 'highpass';
    mix.frequency.value = 32;
    mix.Q.value = -3;
    master = ctx.createGain();
    master.gain.value = muted || paused ? 0 : 1;
    // Leave normal signals untouched. Fold only the top few dB in case
    // several close sounds land together in the same render quantum.
    const pad = ctx.createGain(), peak = ctx.createWaveShaper(), curve = new Float32Array(4097);
    pad.gain.value = .5;
    for (let i = 0; i < curve.length; i++) {
      const x = (i - 2048) / 1024;
      curve[i] = Math.abs(x) < .68 ? x : Math.sign(x) * (.68 + .16 * Math.tanh((Math.abs(x) - .68) / .16));
    }
    peak.curve = curve;
    motion = slowMotion(ctx, mix, pad);
    motion(rate);
    pad.connect(peak).connect(master).connect(ctx.destination);
    echoes = outdoorReflections(ctx, mix);
    air = ctx.createGain();
    insects = ctx.createGain();
    wildlife = ctx.createGain();
    breech = ctx.createGain();
    breech.connect(mix);
    wildlife.connect(insects).connect(air).connect(mix);
    field = makeField(ctx, air, wildlife);
    rainField = precipitation(ctx, air, take, ready);
    field(0, wind, sky);
    rainField(0, sky);
    return sync();
  }

  function sync() {
    if (!master) return;
    clearTimeout(sleepTimer);
    const off = muted || paused, now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(off ? 0 : 1, now, off ? .009 : .035);
    if (!off) return wake();
    lastOffer = -1;
    for (const source of active) source.stop(now + .055);
    sleepTimer = setTimeout(() => {
      if ((muted || paused) && ctx.state === 'running') {
        ctx.suspend().then(() => {
          if (!muted && !paused) wake();
        }).catch(() => {});
      }
    }, 365);
  }

  function play(name, pan = 0, gain = 1, pitch = 1) {
    if (!master || muted || paused || !bank[name] || !(gain > 0)) return;
    if (active.size >= 32 && (name === 'flutter' || name === 'pant' || name === 'buzz' || name === 'butterfly')) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource(), vol = ctx.createGain();
    const width = name === 'shot' ? .16 : name === 'covey' ? .67 : name === 'thunder' ? .62 : .873;
    const side = clamp(pan, -1, 1) * width;
    const p = position(ctx, side);
    if (p.pan && name === 'grass') {
      p.pan.setValueAtTime(side, now);
      p.pan.linearRampToValueAtTime(clamp(side + .43, -.94, .94), now + 1.05);
    } else if (p.pan && name === 'butterfly') {
      p.pan.setValueAtTime(side, now);
      p.pan.linearRampToValueAtTime(side + (side < 0 ? .172 : -.172), now + .36);
    } else if (p.pan && name === 'buzz') {
      // The ladybird banks left after clearing its perch.
      p.pan.setValueAtTime(side, now + .072);
      p.pan.linearRampToValueAtTime(clamp(side - .142, -.96, .96), now + .377);
    } else if (p.pan && name === 'gust') {
      p.pan.setValueAtTime(side, now);
      p.pan.linearRampToValueAtTime(.078, now + .459);
      p.pan.linearRampToValueAtTime(.798, now + 1.16);
    } else if (p.pan && name === 'squallGust') {
      p.pan.setValueAtTime(side, now);
      p.pan.linearRampToValueAtTime(-.19, now + .66);
      p.pan.linearRampToValueAtTime(.84, now + 1.89);
    } else if (p.pan && name === 'thunder') {
      p.pan.setValueAtTime(side, now + .246);
      p.pan.linearRampToValueAtTime(side * .239, now + 2.13);
    } else if (p.pan && name === 'covey') {
      p.pan.setValueAtTime(side, now + .102);
      p.pan.linearRampToValueAtTime(side * .29, now + .78);
      p.pan.linearRampToValueAtTime(-side * .41, now + 1.54);
    }
    src.buffer = take(name);
    src.playbackRate.value = pitch * (1 + random[name]() * TAKES[name][1]);
    vol.gain.value = Math.min(2.5, gain);
    const natural = name === 'bird' || name === 'cricket' || name === 'dusk' || name === 'marginBird';
    const mechanism = name === 'open' || name === 'shell' || name === 'close';
    const inAir = name === 'grass' || name === 'gust' || name === 'squallGust' || name === 'leafTap' || name === 'drip';
    const bus = natural ? wildlife : inAir ? air : mechanism ? breech : mix;
    let shade;
    if (name === 'runstep' || name === 'flutter' || name === 'take' || (name === 'gust' && sky.wet > .05)) {
      // Distance smothers small, high-frequency contacts before body weight.
      shade = ctx.createBiquadFilter();
      shade.type = 'lowpass';
      shade.Q.value = -3;
      const open = name === 'take' ? 5180 : 1450 + 6100 * Math.min(1, gain) ** 1.5;
      const damping = name === 'flutter' ? 0 : name === 'gust' ? .536 : .223;
      shade.frequency.value = open * (1 - damping * sky.wet);
      src.connect(shade).connect(vol);
    } else src.connect(vol);
    vol.connect(p).connect(bus);
    if (['covey','bird','quack','flutter','bark','hit','take','whistle','marginBird'].includes(name)) vol.connect(echoes.far);
    if (['runstep','present','rustle','shake','wetShake','pant','sniff','drip'].includes(name)) vol.connect(echoes.near);
    if (name === 'take' || name === 'present') {
      // The lock can fall within a tenth of a second of a catch. Give
      // the soft contact a little space without moving either cue in time.
      breech.gain.cancelScheduledValues(now);
      breech.gain.setTargetAtTime(.728, now, .009);
      breech.gain.setTargetAtTime(1, now + .154, .085);
    }
    if (name === 'shot') {
      // A short loss of detail at the ear. The breeze comes back first.
      // The quieter inhabitants of the field take longer to resume.
      air.gain.cancelScheduledValues(now);
      air.gain.setTargetAtTime(.55, now, .008);
      air.gain.setTargetAtTime(1, now + .077, .269);
      insects.gain.cancelScheduledValues(now);
      insects.gain.setTargetAtTime(.084, now, .023);
      insects.gain.setTargetAtTime(1, now + .97, .896);
      birdTime = Math.max(birdTime, now + 5.5 + 1.1 * meadow());
      insectTime = Math.max(insectTime, now + 3.03 + .4 * meadow());
      duskTime = Math.max(duskTime, now + 2.11);
      replyTime = Infinity;
    }
    if (name === 'thunder') {
      birdTime = Math.max(birdTime, now + 4.37);
      insectTime = Math.max(insectTime, now + 3.67);
      duskTime = Math.max(duskTime, now + 2.83);
      replyTime = Infinity;
    }
    if (name === 'whistle') {
      birdTime = Math.max(birdTime, now + .72);
      replyTime = Math.max(replyTime, now + .81);
    }
    if (name === 'gust') {
      gustTime = Math.max(gustTime, now + 2.06);
      rustleTime = Math.max(rustleTime, now + 1.416);
    }
    active.add(src);
    src.onended = () => {
      active.delete(src);
      src.disconnect(); shade?.disconnect(); vol.disconnect(); p.disconnect();
    };
    // A pat just as the dog pops up should elicit a quiet nasal breath,
    // not two simultaneous grunts. That breath is the end of each take.
    if (name === 'present') {
      const pat = now - lastOffer < .354;
      lastOffer = now;
      if (pat) {
        vol.gain.value *= 1.55;
        src.start(now, .532);
        return;
      }
    }
    src.start();
  }

  function update(t, dt, speed = .55, weather, playbackRate = 1) {
    wind = clamp(speed, 0, 1.85);
    rate = Number.isFinite(playbackRate) ? clamp(playbackRate, .25, 1) : 1;
    sky.rain = clamp(weather?.rain ?? 0, 0, 1);
    sky.wet = clamp(weather?.wet ?? 0, 0, 1);
    sky.squall = clamp(weather?.squall ?? 0, 0, 1);
    sky.gust = clamp(weather?.gust ?? 0, 0, 1);
    sky.overcast = clamp(weather?.overcast ?? 0, 0, 1);
    sky.sun = clamp(weather?.sun ?? (1 - .843 * sky.overcast), 0, 1);
    sky.sunbreak = clamp(weather?.sunbreak ?? 0, 0, 1);
    sky.rainbow = clamp(weather?.rainbow ?? 0, 0, 1);
    sky.gold = clamp(weather?.gold ?? 0, 0, 1);
    if (!master || muted || paused) return;
    motion(rate);
    const now = ctx.currentTime;
    if (now - lastUpdate < .09) return;
    lastUpdate = now;
    field(t, wind, sky);
    rainField(t, sky);
    const {rain, wet, squall, gust, gold, rainbow, sunbreak, sun} = sky;
    // Sun through a lighter shower brings the hedgerow back to life while
    // the last drops are still visible. A passing gust masks nearby calls.
    const clearing = (.69 * sunbreak + .31 * rainbow) * clamp((.69 - rain) * 4.7, 0, 1);
    const chatter = clamp(1 - rain * .94 - squall * .31 - .364 * gust + .19 * clearing, .045, 1);
    wildlife.gain.setTargetAtTime(chatter * (.81 + .19 * sun), now, .37);

    if (squall > .282 && now >= gustTime && (!gustTime || squall > previousSquall + .001 || wind > 1.15) && ready('squallGust')) {
      play('squallGust', -.938, .418 + .493 * squall);
      gustTime = now + 5.61 + 1.15 * shower();
    }
    previousSquall = squall;
    if (rain > .036 && now >= leafTime) {
      const strength = (.43 + .43 * Math.sqrt(rain)) * (.75 + .433 * shower());
      play('leafTap', shower() * .98, strength);
      leafTime = now + (.213 + .164 * shower()) / (.194 + rain * 1.34);
    }
    if (wet > .391 && rain < .479 && now >= dripTime) {
      play('drip', shower() * .97, (.21 + .67 * wet) * (.83 + .363 * shower()));
      dripTime = now + (1.42 + .97 * shower()) / (.127 + .873 * wet ** 1.43);
    }
    if (rain > .63) recovering = true;
    if (recovering && rain < .36 + .153 * clearing && (rainbow > .12 || sunbreak > .41 || sun > .84)) {
      recovering = false;
      birdTime = Math.max(birdTime, now + .627);
    }
    if (now > birdTime && rain < .408 + .112 * clearing && squall < .68 && gust < .41) {
      const warm = gold > .317 || rainbow > .398;
      const side = meadow() * .95;
      play(warm && evening() < .41 ? 'marginBird' : 'bird', side, .68 + .211 * meadow() + .104 * gold);
      birdTime = now + (10 + 4.86 * meadow()) * (1 - .352 * gold);
      if (warm && evening() < .48) {
        replyTime = now + 1.56 + .497 * evening();
        replyPan = side > 0 ? -.726 : .784;
      }
    }
    if (now > replyTime) {
      if (chatter > .36) play('marginBird', replyPan, .436 + .139 * evening());
      replyTime = Infinity;
    }
    if (now > insectTime && chatter > .34) {
      play('cricket', meadow() * .95, .713 + .213 * meadow() + .139 * gold);
      insectTime = now + (6.11 + 2.64 * meadow()) * (1 - .36 * gold);
    }
    if (gold > .192 && now > duskTime && chatter > .49 && ready('dusk')) {
      play('dusk', evening() * .93, (.46 + .49 * gold) * (.86 + .139 * evening()));
      duskTime = now + 2.67 + .86 * evening();
    }
    if (now > rustleTime) {
      play('grass', .73 * meadow() - .24, (.144 + .384 * wind) * (1 - .41 * wet));
      rustleTime = now + 2.812 + 1.51 * meadow();
    }
  }
  return {
    prepareDevice,unlock, update, play,
    mute(flag) { if (muted !== !!flag) { muted = !!flag; sync(); } },
    pause(flag) { if (paused !== !!flag) { paused = !!flag; sync(); } },
  };
}
