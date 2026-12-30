/* The bad printing itself. It takes a plate as it was designed and samples it
   wrong: from a little to the side (fuzz), from a different place per colour
   (register), from a slipped line (tearing). uPrint sets how wrong. */

export const VERT = `#version 300 es
void main() { gl_Position = vec4(ivec2(gl_VertexID & 1, gl_VertexID >> 1) * 4 - 1, 0, 1); }`;
export const FRAG = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D uPanel;    /* panels and headlines */
uniform sampler2D uShell;    /* the engraving, at rect uRect */
uniform sampler2D uTone;     /* per character: lightness, which one, -, any shell here */
uniform sampler2D uText;     /* the small print: red is ink, green is paper */
uniform sampler2D uSmall;    /* per cell: how small the type is, 0 to 1 */
uniform sampler2D uCell;     /* per cell: its pixel, and in alpha what it shows */
uniform sampler2D uGlyph;    /* the characters, side by side */
uniform vec2 uRamp;          /* how many of those, and how many fit along a cell */
uniform vec3 uInk, uPaper, uGround;
uniform vec2 R, uPointer;        /* pixels, origin top left */
uniform vec4 uRect;          /* where the engraving sits */
uniform float D, C, T, uHeal, uReach, uKick, uRedact, uLod, uWide;
uniform vec4 uPrint;         /* fuzz, colour shift, grain, tearing */

float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }

/* the plate as designed, at one point, without its small print */
vec3 plate(vec2 p) {
  vec3 base = textureLod(uPanel, p / R, 0.).rgb;
  vec4 cell = texelFetch(uCell, ivec2(p / C), 0);
  int s = int(cell.a * 255. + .5);
  if (s == 4) return base;
  if (s == 3) return cell.rgb;
  if (s == 0) {
    vec2 u = (p - uRect.xy) / uRect.zw;
    if (u.x <= 0. || u.y <= 0. || u.x >= 1. || u.y >= 1.) return base;
    vec4 a = textureLod(uShell, u, uLod);
    /* a little more colour than the engraving has; site.css does the same */
    a.rgb = clamp(mix(vec3(dot(a.rgb, vec3(.213, .715, .072))), a.rgb, 1.25), 0., a.a);
    return base * (1. - a.a) + a.rgb;
  }
  /* characters or halftone, on paper where there is shell */
  vec2 g = p / C * uRamp.y, f = fract(g);
  vec4 tone = texelFetch(uTone, ivec2(g), 0);
  if (tone.a < .5) return base;
  float ink;
  if (s == 1) ink = textureLod(uGlyph, vec2((floor(tone.g * 255. + .5) + clamp(f.x, .04, .96)) / uRamp.x, f.y), 0.).r;
  else { float soft = uRamp.y / C, dot = .34 * sqrt(max(0., 1.12 - tone.r)); ink = 1. - smoothstep(dot - soft, dot + soft, length(fract(f * 2.) - .5) * .5); }
  return mix(uRedact > .5 ? uGround : uPaper, uInk, ink);
}
vec3 art(vec2 p) {
  p = clamp(p, vec2(.5), R - .5);
  vec2 t = textureLod(uText, p / R, 0.).rg;
  return mix(mix(plate(p), uInk, t.r), uPaper, t.g);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, R.y - gl_FragCoord.y);
  vec2 dp = p - uPointer;
  float good = uHeal * exp(-dot(dp, dp) / (uReach * uReach));
  float bad = 1. - good;
  float beat = floor(T * 12.);
  /* small type takes the same abuse in proportion, or it stops being type */
  float small = textureLod(uSmall, p / (C * vec2(textureSize(uSmall, 0))), 0.).r;

  /* tearing: thin bands of a few zones slip sideways and catch */
  float band = floor(p.y / (C * .25));
  float zone = smoothstep(.62 - uPrint.w * .34, .92 - uPrint.w * .3, n(vec2(p.y / (C * 3.4), floor(T * 1.3) * 7.3)));
  float slip = (h(vec2(band, floor(T * 5.))) - .5) * zone * step(h(vec2(band * 1.7, floor(T * 2.6))), .2 + uPrint.w * .6);
  slip *= .65 - .45 * small;
  p.x += slip * C * uPrint.w * 5. * bad;

  /* fuzz: every pixel is taken from somewhere near where it should be; in
     patches the ink really sprays */
  float patchy = n(p / (C * 3.2) + vec2(T * .05, -T * .03)) * .65 + n(p / (C * .9) - T * .04) * .35;
  float spray = smoothstep(.50, .82, patchy);
  float rad = uPrint.x * D * mix(uWide * (1.5 + 17. * spray * spray), 1.5 + 3. * spray * spray, small) * bad;
  vec2 g = floor(p / (D * .6));
  float a = h(g + beat * .613) * 6.2832, l = h(g.yx + beat * .371 + 9.);
  vec2 q = p + vec2(cos(a), sin(a)) * rad * l * l;

  /* register: red and blue drift apart, more at the edges and in motion */
  vec2 off = vec2(1., .28) * (.6 + 1.5 * n(p / (C * 7.) + T * .06)) + (p - R * .5) / max(R.x, R.y) * 2.6;
  off *= uPrint.y * D * 6. * uWide * mix(1., .45, small) * bad * bad;
  off += vec2(.25, 1.) * uKick * uPrint.y * D * 16.;
  off.x += slip * C * uPrint.y * 1.1;
  vec3 c = vec3(art(q + off).r, art(q).g, art(q - off).b);

  /* starved ink: pinholes of bare paper, mottled the way a drum lays it down */
  float lum = dot(c, vec3(.3, .59, .11));
  float mott = n(p / (D * 1.7)) * .55 + n(p / (D * 5.3)) * .3 + n(p / (D * 23.)) * .15;
  c = mix(c, uPaper, smoothstep(.70, .90, mott) * uPrint.z * .34 * bad * (1. - .45 * step(lum, .12)));
  c *= 1. - (1. - smoothstep(.18, .36, mott)) * uPrint.z * .30 * bad;

  /* grain, then the odd hair and fleck of dust */
  float gr = h(g * 1.13 + beat) + h(g.yx * .91 - beat) - 1.;
  c += gr * uPrint.z * (.13 + .17 * (1. - abs(lum * 2. - 1.)));
  vec3 cg = vec3(h(g + 3. + beat), h(g + 17. + beat), h(g + 31. + beat)) - .5;
  c += cg * uPrint.z * uPrint.y * .20;
  vec2 dc = floor(p / (D * 46.)), dq = fract(p / (D * 46.)) - .5 - (vec2(h(dc + floor(T * .7)), h(dc.yx + 4.)) - .5) * .8;
  float fleck = step(h(dc * 1.9 + floor(T * .7)), uPrint.z * .13) * (1. - smoothstep(.012, .030, length(dq * vec2(1., .55 + h(dc) * 1.3))));
  c = mix(c, lum > .45 ? uInk : uPaper, fleck * .85);

  o = vec4(clamp(c, 0., 1.), 1.);
}`;
