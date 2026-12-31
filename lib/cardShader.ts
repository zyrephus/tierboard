/**
 * GLSL shaders for TierBoard's Three.js collectible company cards.
 *
 * Aesthetic: Dark anodized titanium/obsidian matte body with subtle brushed micro-grain,
 * micro-etched geometric foil pattern, pointer-reactive specular reflection, grazing bezel
 * rim light, and restrained holographic diffraction sheen anchored to sector/tier hues.
 */

export const CARD_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const CARD_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform vec2 uMouse;
  uniform float uHover;
  uniform float uTime;
  uniform vec2 uResolution;
  uniform vec3 uAccent;
  uniform vec3 uAccentSecondary;
  uniform float uPicked;
  uniform float uChampion;

  // Lightweight deterministic hash for anodized bead-blast grain
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  // Restrained cosine iridescence anchored to the card's accent pair
  vec3 foilSpectrum(float phase, vec3 primary, vec3 secondary) {
    vec3 prism = 0.5 + 0.5 * cos(6.28318 * (phase + vec3(0.0, 0.33, 0.67)));
    vec3 tinted = mix(primary, secondary, 0.5 + 0.5 * sin(phase * 3.14159));
    return mix(tinted, prism, 0.42);
  }

  void main() {
    vec2 uv = vUv;
    float aspect = uResolution.x / max(uResolution.y, 1.0);

    // ── 1. Dark anodized matte substrate ───────────────────────────────────
    vec3 baseBottom = vec3(0.058, 0.062, 0.078);
    vec3 baseTop    = vec3(0.102, 0.108, 0.132);
    float diagGrad  = clamp(uv.y * 0.72 + (1.0 - uv.x) * 0.28, 0.0, 1.0);
    vec3 color = mix(baseBottom, baseTop, diagGrad);

    // Subtle ambient top-left studio softbox so the card feels dimensional at rest
    vec2 ambientPos = vec2(0.24, 0.84);
    vec2 ambDelta = (uv - ambientPos) * vec2(aspect, 1.0);
    float ambientGlow = exp(-dot(ambDelta, ambDelta) * 2.2);
    color += vec3(0.048, 0.052, 0.066) * ambientGlow;
    color += uAccent * (0.042 * ambientGlow);

    // Subtle brushed anodized micro-grain (anisotropic horizontal + fine bead grain)
    vec2 px = uv * uResolution;
    float brushed = hash21(vec2(floor(px.x * 0.25), floor(px.y * 1.1)));
    float fineGrain = hash21(floor(px * 0.85));
    color += (brushed - 0.5) * 0.012 + (fineGrain - 0.5) * 0.010;

    // ── 2. Micro-etched collectible diamond foil pattern ───────────────────
    vec2 etchedUv = (uv - 0.5) * vec2(aspect, 1.0) * 46.0;
    float diagA = abs(sin((etchedUv.x + etchedUv.y) * 3.14159));
    float diagB = abs(sin((etchedUv.x - etchedUv.y) * 3.14159));
    float microLattice = smoothstep(0.955, 1.0, max(diagA, diagB));
    float fineGroove = 0.5 + 0.5 * sin((etchedUv.x * 0.55 + etchedUv.y * 0.8) * 6.28318);

    // Whisper-subtle architectural foil texture at rest
    color += uAccent * (microLattice * 0.008);

    // Keep the center slightly more matte so overlaid DOM text stays razor sharp,
    // while specular & holographic foil gleam strongest across the perimeter and bevel.
    vec2 fromCenter = (uv - 0.5) * vec2(1.0, 0.9);
    float edgeBoost = mix(0.62, 1.18, smoothstep(0.12, 0.58, length(fromCenter)));

    // ── 3. Pointer-reactive specular reflection ────────────────────────────
    vec2 pointer = mix(vec2(0.28, 0.78), uMouse, uHover);
    vec2 delta = (uv - pointer) * vec2(aspect, 1.0);
    float distSq = dot(delta, delta);

    // Broad satin anodized sheen + refined specular hotspot
    float broadSpec = exp(-distSq * 3.4);
    float tightSpec = exp(-distSq * 15.0);

    vec3 specTint = mix(vec3(0.92, 0.94, 1.0), uAccent, 0.34);
    color += specTint * (broadSpec * (0.032 + 0.095 * uHover) * edgeBoost);
    color += vec3(0.97, 0.98, 1.0) * (tightSpec * (0.012 + 0.068 * uHover));

    // ── 4. Holographic / foil diffraction sweep ────────────────────────────
    vec2 tiltVec = (pointer - 0.5) * 2.0;
    float sweepCoord = dot(uv - 0.5, vec2(0.82, 0.57));
    float sweepCenter = dot(tiltVec, vec2(0.45, 0.32));
    float sweepBand = exp(-pow((sweepCoord - sweepCenter) * 4.4, 2.0));
    float secondaryBand = exp(-pow((sweepCoord + sweepCenter * 0.65 - 0.2) * 6.8, 2.0));

    float phase =
      sweepCoord * 2.3 +
      tiltVec.x * 0.75 +
      tiltVec.y * 0.55 +
      uTime * 0.12;

    vec3 holo = foilSpectrum(phase, uAccent, uAccentSecondary);
    float foilMask = (0.45 + 0.55 * fineGroove) * (sweepBand * 0.72 + secondaryBand * 0.34);
    float foilStrength = (0.03 + 0.145 * uHover + 0.09 * uPicked) * foilMask * edgeBoost;

    // Delicate sparkle on micro-etching where specular & foil intersect
    float etchCatch = microLattice * (broadSpec * 0.7 + sweepBand * 0.45) * (0.02 + 0.09 * uHover);

    color += holo * foilStrength;
    color += mix(holo, vec3(1.0), 0.25) * etchCatch;

    // ── 5. Anodized chamfered edge rim & inner bezel highlight ─────────────
    vec2 edge = min(uv, 1.0 - uv) * vec2(aspect, 1.0);
    float minEdge = min(edge.x, edge.y);

    // Outer specular edge catch biased toward the pointer direction
    vec2 edgeNormal = normalize(uv - 0.5 + 1e-5);
    float rimFacing = clamp(dot(edgeNormal, normalize(pointer - 0.5 + vec2(0.001, 0.001))) * 0.5 + 0.5, 0.0, 1.0);
    float outerRim = smoothstep(0.055, 0.0, minEdge);
    color += mix(uAccent, vec3(0.95, 0.96, 1.0), 0.42) * outerRim * (0.09 + 0.22 * uHover * rimFacing);

    // Subtle inset card frame line (~10px equivalent)
    float insetDist = abs(minEdge - 0.032);
    float innerFrame = smoothstep(0.0045, 0.0, insetDist);
    color += mix(vec3(0.55, 0.58, 0.68), uAccent, 0.5) * innerFrame * (0.075 + 0.14 * uHover * rimFacing);

    // Champion / Picked accent luminescence
    if (uChampion > 0.01) {
      vec3 champGold = vec3(0.95, 0.78, 0.42);
      float topCrest = exp(-pow(uv.y - 0.96, 2.0) * 65.0);
      color += champGold * (topCrest * 0.16 * uChampion + outerRim * 0.08 * uChampion);
    }

    if (uPicked > 0.01) {
      color += mix(uAccent, vec3(0.95, 0.98, 1.0), 0.35) * (0.08 + outerRim * 0.28) * uPicked;
    }

    // Gentle vignette to keep center typography contrast ultra-high
    vec2 centered = uv - 0.5;
    float vig = 1.0 - dot(centered, centered) * 0.38;
    color *= clamp(vig, 0.78, 1.0);

    gl_FragColor = vec4(color, 1.0);
  }
`;
