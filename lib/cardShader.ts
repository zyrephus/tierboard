/**
 * GLSL shaders for TierBoard's Three.js collectible company cards.
 *
 * Aesthetic: Rich Dark-Toned Brand Color + Restrained White-Spot Light Blurs —
 * deep, saturated logo-derived color tones (never washed-out white, never flat black),
 * elevated by tasteful soft-blurred white studio light blooms and a subtle glossy
 * specular reflection that glides smoothly with pointer tilt.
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

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec2 uv = vUv;
    float aspect = uResolution.x / max(uResolution.y, 1.0);

    // ── 1. Rich dark-toned brand substrate driven by the logo's colors ────
    vec3 darkPrimary   = mix(vec3(0.09, 0.11, 0.16), uAccent * 0.62, 0.78);
    vec3 darkSecondary = mix(vec3(0.05, 0.07, 0.11), uAccentSecondary * 0.44, 0.72);
    vec3 darkCorner    = mix(vec3(0.04, 0.05, 0.09), uAccent * 0.34, 0.68);

    float diagGrad = clamp(uv.y * 0.68 + (1.0 - uv.x) * 0.32, 0.0, 1.0);
    vec3 color = mix(darkSecondary, darkPrimary, diagGrad);

    // Deeper corner vignette for sculptural depth
    vec2 cornerDelta = (uv - vec2(0.18, 0.16)) * vec2(aspect, 1.0);
    float cornerPool = exp(-dot(cornerDelta, cornerDelta) * 2.0);
    color = mix(color, darkCorner, cornerPool * 0.45);

    // Subtle satin micro-grain for smooth gradients
    vec2 px = uv * uResolution;
    float grain = hash21(floor(px * 0.9));
    color += (grain - 0.5) * 0.008;

    // ── 2. Restrained luminous white-spot blurs (studio light orbs) ───────
    vec2 pointer = mix(vec2(0.32, 0.68), uMouse, uHover);
    vec2 tiltVec = (pointer - 0.5) * 2.0;

    // Orb 1: Soft primary white bloom (upper-left / center at rest, glides with pointer)
    vec2 orb1Pos = mix(vec2(0.28, 0.62), pointer, 0.55 * uHover);
    vec2 d1 = (uv - orb1Pos) * vec2(aspect * 0.92, 1.05);
    float whiteBlur1 = exp(-dot(d1, d1) * 3.8);

    // Orb 2: Subtle counter-drifting secondary white bloom (lower-right)
    vec2 orb2Pos = vec2(0.76, 0.28) - tiltVec * (0.10 * uHover);
    vec2 d2 = (uv - orb2Pos) * vec2(aspect * 1.08, 0.9);
    float whiteBlur2 = exp(-dot(d2, d2) * 4.8);

    // Orb 3: Crisp specular hotspot following the cursor on hover
    vec2 dSpec = (uv - pointer) * vec2(aspect, 1.0);
    float specSpot = exp(-dot(dSpec, dSpec) * 12.0);

    // Soft diagonal glossy reflection sweep
    float sweepCoord = dot(uv - 0.5, vec2(0.78, 0.62));
    float sweepCenter = dot(tiltVec, vec2(0.45, 0.34));
    float glossBand = exp(-pow((sweepCoord - sweepCenter) * 4.8, 2.0));

    // Restrained white-spot blend so the rich dark color stays dominant & vibrant
    float whiteAmt =
      whiteBlur1 * (0.14 + 0.09 * uHover) +
      whiteBlur2 * (0.09 + 0.06 * uHover) +
      specSpot   * (0.03 + 0.16 * uHover) +
      glossBand  * (0.03 + 0.10 * uHover);

    color = mix(color, vec3(0.97, 0.98, 1.0), clamp(whiteAmt, 0.0, 0.36));

    // Subtle colored rim luminance
    vec2 edge = min(uv, 1.0 - uv) * vec2(aspect, 1.0);
    float minEdge = min(edge.x, edge.y);
    float outerRim = smoothstep(0.036, 0.0, minEdge);
    vec2 edgeNormal = normalize(uv - 0.5 + 1e-5);
    float rimFacing = clamp(dot(edgeNormal, normalize(pointer - 0.5 + vec2(0.001, 0.001))) * 0.5 + 0.5, 0.0, 1.0);

    color += mix(uAccent, vec3(1.0), 0.55) * outerRim * (0.08 + 0.16 * uHover * rimFacing);

    if (uPicked > 0.01) {
      color = mix(color, vec3(1.0), 0.12 * uPicked);
    }

    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
`;
