// Archeon, drawn by a single shader: no pictures, every hair is worked out for every pixel. pet.js says how he stands and
// feels, this file only draws it. The same text runs on the web page (site/), so it keeps to what WebGL 1 knows too.
export const DECL = String.raw`
// ---- what pet.js says at every frame (its _draw)
uniform float pxs;   // the size of a screen pixel in drawing units: how soft an edge has to be
uniform float t;     // his own time in seconds: the line wobbles and the whiskers sway by it
uniform float ang;   // how far he is rolled or leans
uniform float ear;   // ears: 1 pricked up, -1 laid back
uniform float fl;    // fluffiness, 0 to 1 (a setting)
uniform float es;    // size of the eyes, 1 = as drawn (a setting)
uniform float mean;  // how mean he looks, 0 to 1 (a setting)
uniform float happy, wide, mouth;            // red cheeks and a smile; wide awake; how crooked the mouth is
uniform vec3 R0, R1, R2;                     // where he turns his head: the rows of a rotation
uniform vec4 Qv;                             // squash and stretch of the whole body, a 2x2 matrix
uniform vec3 comb;                           // which way the fur is blown
uniform vec4 touch;                          // the pointer on his fur: where (xy), how much (z)
uniform vec2 tdir;                           // and which way it strokes
uniform vec3 iris;                           // colour of the eyes
uniform vec2 gaze, lid, shut;                // where he looks; how high each lid is; how shut each eye is
uniform vec4 eA;                             // mouth open, lids tilted, lower lids up, smiling with the eyes
uniform vec4 eP;                             // size of the pupils, size of the eyes, dizzy, brows
uniform vec4 footL, footR, handL, handR;     // where a foot is (xy), its angle or how flat on glass (z), how much of it shows (w)
uniform vec4 arms, hips;                     // the roots of both arms and both legs
uniform vec2 sole;                           // how much each foot shows its sole

const float C = .76;                    // radius of the body
const vec3 INK = vec3(.27, .22, .23);   // colour of the drawn line

// ---- small tools

// one number in, something that looks random out
float hash1(float n) {
    return fract(sin(n * 127.1 + 3.7) * 43758.5453);
}

// the same for a point
float hash2(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * .1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

// soft clouds: random values with smooth ways between them
float cloud(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}

mat2 rot(float a) {
    float c = cos(a), s = sin(a);
    return mat2(c, s, -s, c);
}

// ---- his parts, each as a distance: below zero is inside

// the outline: tufts of fur as if drawn with a pen, a = angle in the body's frame
float edge(float a, float bo) {
    float x = a / 6.2831853, b = 0.;
    // fine hairs in groups, with a calm line between them
    for (int j = 0; j < 2; j++) {
        float N = j == 0 ? 58. : 37.;
        float y = x * N + float(j) * .37;
        for (int k = -1; k <= 1; k++) {
            float i = floor(y) + float(k), m = mod(i, N) + float(j) * 70.;
            float d = (y - (i + .5 + (hash1(m) - .5) * .5)) / (.62 + .3 * hash1(m + 4.));
            float q = max(0., 1. - abs(d)), dir = hash1(floor(m / 5.) + 2.) < .5 ? -1. : 1.;
            b = max(b, (.25 + .75 * hash1(m + 7.)) * (d * dir < 0. ? q : q * q * q));
        }
    }
    // the tuft on top of his head
    float top = mod(a - 1.62 + 3.14159, 6.2831853) - 3.14159;
    float cow = 0.;
    for (int k = 0; k < 3; k++) {
        float d = (top - (float(k) - 1.) * .085) / .075;
        float q = max(0., 1. - abs(d));
        cow = max(cow, (k == 1 ? 1. : .62) * (d < 0. ? q : q * q));
    }
    return C + .012 * sin(a * 3. + 1.) + .012 * sin(a * 2.) + (.014 + .050 * fl) * b + (.07 + .12 * fl) * cow;
}

// max and min without a crease where the two meet; k: how wide the seam is
float smoothMax(float a, float b, float k) {
    float h = max(k - abs(a - b), 0.) / k;
    return max(a, b) + h * h * k * .25;
}

// distance to a stroke of the pen from a to b that gets thinner
float stroke(vec2 p, vec2 a, vec2 b, float w) {
    vec2 d = b - a;
    float h = clamp(dot(p - a, d) / dot(d, d), 0., 1.);
    return length(p - a - d * h) - w * (1. - h * .85);
}

float smoothMin(float a, float b, float k) {
    return -smoothMax(-a, -b, k);
}

// a limb: from its root at the body to the end, rounded, with a slightly fluffy edge
float limb(vec2 p, vec2 a, vec2 b, float w0, float w1) {
    vec2 d = b - a;
    float h = clamp(dot(p - a, d) / max(dot(d, d), 1e-5), 0., 1.);
    return length(p - a - d * h) - mix(w0, w1, h) -
           (hash2(floor(vec2(atan(p.y - b.y, p.x - b.x) * 9., h * 8.))) - .5) * .012 * fl;
}

// tufts of fur around a small shape, in the same hand as the body's outline
float tuft(float a, float N, float sd0) {
    float y = a / 6.2831853 * N, b = 0.;
    for (int k = -1; k <= 1; k++) {
        float j = floor(y) + float(k), m = mod(j, N) + sd0;
        float d = (y - (j + .5 + (hash1(m) - .5) * .5)) / .78;
        float q = max(0., 1. - abs(d));
        b = max(b, (.35 + .65 * hash1(m + 7.)) * (d < 0. ? q : q * q * q));
    }
    return b;
}

// a foot: x = the whole leg, y = the paw alone; s: 0 stands on the ground, 1 shows the sole
vec2 foot(vec2 p, vec4 f, float sg, float s) {
    if (f.w < .02 || length(p - f.xy) > .75)
        return vec2(.6);
    vec2 q = rot(f.z) * (p - f.xy);
    vec2 rd = mix(vec2(.178, .108), vec2(.142, .152), s);
    float m = (length(q / rd) - 1.) * min(rd.x, rd.y);
    for (int i = 0; i < 3; i++) {
        float k = float(i) - 1.;
        vec2 c = mix(vec2(k * .112, -.052 + .012 * abs(k)), vec2(k * .092, .128 - .030 * abs(k)), s);
        m = smoothMin(m, length(q - c) - mix(.064, .056, s), .022);
    }
    float up = mix(smoothstep(-.05, .04, q.y), smoothstep(.07, -.03, q.y), s);
    m -= tuft(atan(q.y, q.x), 15., sg * 9. + 20.) * (.016 + .034 * fl) * up;
    vec2 a = sg < 0. ? hips.xy : hips.zw, b = f.xy + vec2(0., .05), d = b - a;
    float h = clamp(dot(p - a, d) / max(dot(d, d), 1e-5), 0., 1.);
    float l = length(p - a - d * h) - mix(.19, .128, h) -
              tuft(h * 4. + (p.x > f.x ? 3. : 0.), 9., sg * 5. + 40.) * (.012 + .034 * fl);
    return vec2(smoothMin(m, l, .05), m) + (1. - f.w) * .12;
}

// a paw: short, wide at the root and narrowing, like an ear
float hand(vec2 p, vec4 f, float sg) {
    vec2 a = sg < 0. ? arms.xy : arms.zw;
    return mix(.6, limb(p, a, f.xy, .135, .088), step(.02, f.w)) + (1. - f.w) * .13;
}

// ---- all of him: the colour of one pixel. From the back to the front, each part painted over the ones before
vec4 archeon(vec2 uv) {
    mat3 R = mat3(R0, R1, R2);
    mat2 Q = mat2(Qv.xy, Qv.zw);
    float px = pxs;
    // drawing units: 0 in the middle of him, y up, the body has a radius of C
    vec2 u = (uv * 2. - 1.) * vec2(1., -1.) * 1.5;
    u = Q * u;
    float r = length(u);
    if (r > 1.35)
        return vec4(0.);
    float bo = floor(t * 7.);
    // the line wobbles a little, like animation drawn on paper
    vec2 uw = u + (vec2(cloud(u * 5. + bo * 3.1), cloud(u * 5. + bo * 5.7 + 9.)) - .5) * .010;
    float rw = length(uw);
    vec2 e = uw / max(rw, .001);
    float lean = dot(vec2(-e.y, e.x), comb.xy);
    float out1 = max(0., rw - C + .06);
    // fur under the pointer bends the way it is stroked
    float th = touch.z * exp(-dot(u - touch.xy, u - touch.xy) * 5.);
    float a = atan(uw.y, uw.x) + ang + lean * out1 * 2.6 + dot(vec2(-e.y, e.x), tdir) * th * out1 * 2.;
    // the slope of the outline makes a tuft's side as sharp as its tip
    float E0 = edge(a, bo), E1 = edge(a + .012, bo);
    float gr = (E1 - E0) / .012 / max(rw, .3);
    float sd = (rw - E0) / sqrt(1. + gr * gr * .7);
    // ears: small, rounded, trailing slightly behind the movement
    float inr = 9.;
    for (int i = 0; i < 2; i++) {
        float sg = i == 0 ? -1. : 1.;
        vec3 c = normalize(vec3(sg * (.52 + .05 * -ear), .80, -.05)) * C * R;
        vec2 dr = normalize(c.xy + vec2(1e-4));
        dr = normalize(dr + vec2(dr.y, -dr.x) * sg * (.10 - .55 * min(ear, 0.)) - comb.xy * .22);
        vec2 q = uw - c.xy * .97;
        vec2 l = vec2(dot(q, vec2(dr.y, -dr.x)), dot(q, dr));
        float hh = .215 + .035 * max(ear, 0.), y = clamp(l.y / hh, -.5, 1.);
        float wd = .118 * sqrt(max(0., 1. - y * y * y * y)) * (1. - .30 * max(y, 0.));
        float ti = (hash2(vec2(floor(l.y * 46.), sg)) - .5) * .014 * fl;
        float se = max(abs(l.x) - wd - ti, l.y - hh);
        sd = min(sd, mix(se, sd, smoothstep(.02, -.06, l.y)));
        inr = min(inr, (length(vec2(l.x / .060, (l.y - .085) / .095)) - 1.) * .06);
    }
    // sb: the body alone; sd: with legs and arms grown together with it
    float sb = sd;
    vec2 fL = foot(uw, footL, -1., sole.x), fR = foot(uw, footR, 1., sole.y);
    float hL = hand(uw, handL, -1.), hR = hand(uw, handR, 1.);
    float ft = min(fL.x, fR.x), hd = min(hL, hR);
    sd = smoothMin(sd, ft, .018);
    sd = smoothMin(sd, hd, .035);
    float al = 1. - smoothstep(-px, px, sd - .010);
    if (al <= 0.)
        return vec4(0.);
    // patches: warm white, painted shadow, cool light from below
    vec3 n = vec3(u, sqrt(max(0., 1.02 - r * r)));
    float w = (cloud(u * 2.6 + 4.) - .5) * .10 + (cloud(rot(ang) * u * 17.) - .5) * .07;
    float L = dot(normalize(n), normalize(vec3(-.40, .74, .54))) + w;
    vec3 col = vec3(.985, .968, .918);
    vec3 fur = mix(col * vec3(.835, .845, .885), col, smoothstep(.0, .07, L)) *
               (1. + (cloud(u * 9. + 2.) - .5) * .03 + (cloud(u * 31.) - .5) * .018);
    // cream belly
    {
        vec3 c = normalize(vec3(0., -.52, .80)) * C * R;
        vec2 q = rot(ang) * (uw - c.xy);
        float by = length(q * vec2(1., 1.12)) - .44 + (cloud(q * 18.) - .5) * .035;
        col = mix(col, vec3(1., .935, .80), (1. - smoothstep(-.012, .012, by)) * .72 * smoothstep(0., .3, c.z));
    }
    col = mix(col * vec3(.835, .845, .885), col, smoothstep(.0, .07, L));
    col *= 1. + (cloud(u * 9. + 2.) - .5) * .03 + (cloud(u * 31.) - .5) * .018;
    col =
        mix(col, vec3(.93, .76, .70),
            (1. - smoothstep(-.008, .012, inr)) * smoothstep(-.02, .03, rw - C + .01) * .75 * smoothstep(-px, px, hd));
    // single strokes of fur
    for (int i = 0; i < 18; i++) {
        float k = float(i);
        float z = 1. - 2. * (k + .5) / 18., f = k * 2.39996 + .6;
        vec3 d = vec3(sqrt(1. - z * z) * cos(f), z, sqrt(1. - z * z) * sin(f));
        vec3 s = d * R;
        if (s.z < .25)
            continue;
        if (d.z > 0. && length((d.xy - vec2(0., .10)) * vec2(.82, 1.35)) < .62)
            continue;
        vec2 c = s.xy * (C - .05), dn = normalize(s.xy * .6 + comb.xy * -.5 + vec2(.02, -.7)), sv = vec2(-dn.y, dn.x);
        float ln = .045 + .03 * hash1(k + 5.);
        float q = min(stroke(uw, c, c + dn * ln, .0065),
                      min(stroke(uw, c + sv * .036, c + sv * .034 + dn * ln * .75, .006),
                          stroke(uw, c - sv * .034 - dn * .012, c - sv * .032 + dn * ln * .6, .006)));
        col = mix(col, vec3(.56, .53, .54), (1. - smoothstep(-px, px, q)) * .62 * smoothstep(.25, .5, s.z));
    }
    // the face: round eyes set wide apart, small pupils
    float re = .122 * es * eP.y;
    float sx = .40;
    for (int i = 0; i < 2; i++) {
        float sg = i == 0 ? -1. : 1.;
        vec3 cb = normalize(vec3(sg * sx, .20, .86)) * C;
        vec3 c = cb * R;
        if (c.z < .08)
            continue;
        float fs = clamp(c.z / C * 1.15, .35, 1.);
        vec2 ax = normalize(c.xy + vec2(1e-4));
        vec2 q = uw - c.xy;
        q += ax * dot(q, ax) * (1. / fs - 1.);
        q = rot(ang) * q;
        // cheeks
        vec2 ck = q - vec2(sg * .055, -.215);
        col = mix(col, vec3(.96, .62, .55),
                  (.07 + .50 * happy) * exp(-dot(ck * vec2(1., 1.5), ck * vec2(1., 1.5)) * 150.));
        float ct = i == 0 ? shut.x : shut.y, tp = i == 0 ? lid.x : lid.y;
        // closing, an eye gets a touch wider and lower
        vec2 m = q / re;
        m.x /= 1. + .13 * ct;
        float x = m.x, x2 = x * x;
        float M = mix(-.30 + .40 * x2, .34 - .78 * x2, eA.w);
        float up = mix(tp + eA.y * sg * x - .10 * x2, M, ct), lo = mix(-1.35 + eA.z * .75 - .28 * eA.z * x2, M, ct);
        // one shape = one unbroken outline: a circle cut by both lids
        float sl = mix(1., 1. / sqrt(1. + x2 * 1.3), ct);
        float sd2 = smoothMax(length(m) - 1., smoothMax((m.y - up) * sl, (lo - m.y) * sl, .05), mix(.16, .05, ct)) * re;
        float inn = 1. - smoothstep(-px, px, sd2);
        // white, iris, pupil and two highlights
        vec2 p = q - gaze * vec2(.105, .110) * es;
        float pd = length(p), pr = .050 * es * eP.x, ir = pr + .017 * es;
        vec3 ey = mix(vec3(1., .995, .98), vec3(.86, .87, .91), smoothstep(-.30, -.02, m.y - min(up, 1.)) * .8);
        ey = mix(ey, iris * .62 + .06, 1. - smoothstep(-px, px, pd - ir));
        ey = mix(ey, iris * .30, (1. - smoothstep(0., px * 1.3, abs(pd - ir) - .002)));
        ey = mix(ey, vec3(.075, .055, .065), 1. - smoothstep(-px, px, pd - pr));
        ey = mix(ey, vec3(1.), 1. - smoothstep(-px, px, length(p - vec2(-.34, .40) * pr) - .34 * pr));
        ey = mix(ey, vec3(1.), (1. - smoothstep(-px, px, length(p - vec2(.38, -.36) * pr) - .16 * pr)) * .85);
        // dizziness: a spiral instead of the pupil
        if (eP.z > .01) {
            float k = length(m);
            float f = abs(fract(k * 2.1 - sg * atan(m.y, m.x) / 6.2831853 - t * 1.3) - .5);
            ey = mix(ey, mix(vec3(1., .995, .98), INK, smoothstep(.30, .38, f) * smoothstep(1., .8, k)), eP.z);
        }
        col = mix(col, ey, inn);
        // the line around it, thicker at the upper lid
        float upE = smoothstep(.22, .02, abs(m.y - up) * (1. - .2 * ct));
        float lw = .0055 + .0060 * upE * (1. - .45 * x2) + .0022 * ct;
        col = mix(col, INK * .82, (1. - smoothstep(-px * .4, px * 1.1, abs(sd2) - lw)) * .97);
        // a brow only with a marked expression
        {
            float bh = .205 * es + .030 * eP.w + max(0., tp - 1.) * .02;
            vec2 b0 = vec2(-.062, bh + sg * eA.y * -.085), b1 = vec2(.062, bh + sg * eA.y * .085);
            b0.y -= .0;
            float bw = .0085;
            vec2 z = q;
            z.y += dot(q.x, q.x) * 2.2;
            vec2 bd = b1 - b0;
            float hh = clamp(dot(z - b0, bd) / dot(bd, bd), 0., 1.);
            float bl = length(z - b0 - bd * hh) - bw * (1. - .55 * abs(hh * 2. - 1.));
            col = mix(col, INK, (1. - smoothstep(-px, px, bl)) * clamp(abs(eP.w), 0., 1.) * .85);
        }
        // whiskers
        for (int j = 0; j < 2; j++) {
            float y = float(j);
            vec2 a0 = vec2(sg * .135, -.115 - y * .060),
                 a1 = a0 + vec2(sg * (.20 - .03 * y), .028 - y * .050 + .02 * sin(t * 1.6 + y));
            vec2 z = q - vec2(0., -.05 * pow(abs(q.x - a0.x), 2.) * 6.);
            col = mix(col, INK, (1. - smoothstep(-px, px, stroke(z, a0, a1, .0062))) * .8);
        }
    }
    // nose and mouth
    {
        vec3 c = normalize(vec3(0., .115, .95)) * C * R;
        if (c.z > .1) {
            vec2 q = rot(ang) * (uw - c.xy);
            float no = length(vec2(q.x * (1. - q.y * 4.5), q.y * 1.55)) - .040;
            col = mix(col, INK * .72, 1. - smoothstep(-px, px, no));
            col = mix(col, vec3(.72, .66, .66),
                      (1. - smoothstep(-px, px, length((q - vec2(-.008, .011)) * vec2(1., 1.8)) - .009)) * .8);
            q.y += .105 + .012 * happy;
            float wd = .085 + .055 * happy;
            float x = q.x / wd;
            float y = q.y - (x * x - .4) * (.004 + .045 * happy) - x * .014 * mouth;
            if (eA.x > .03) {
                // the true distance from an ellipse: with the mouth nearly shut the shape doesn't spill sideways
                float o = max(eA.x, .14), on = smoothstep(.03, .14, eA.x);
                vec2 rd = vec2(.088, .105 * o), b = vec2(q.x, q.y - .004) / rd;
                float k0 = length(b),
                      md = max(k0 * (k0 - 1.) / max(length(b / rd), 1e-3), q.y - .004 - .010 * b.x * b.x);
                vec3 mc = mix(vec3(.45, .13, .14), vec3(.95, .55, .52),
                              smoothstep(-.010, .010, -.052 * o - q.y - .5 * q.x * q.x));
                col = mix(col, mc, (1. - smoothstep(-px, px, md)) * on);
                col = mix(col, INK, (1. - smoothstep(0., px * 1.5, abs(md) - .0062)) * .95 * on);
            }
            float mm = max(abs(y) - .0068 * (1.25 - x * x * .6), (abs(x) - 1.) * wd);
            col = mix(col, INK, (1. - smoothstep(-px * .5, px, mm)) * .9 * (1. - smoothstep(.04, .18, eA.x)));
        }
    }
    // arms lie on the body and ears; the shoulder itself melts into the fur, so it covers neither eyes nor belly
    for (int i = 0; i < 2; i++) {
        vec4 f = i == 0 ? handL : handR;
        float h = i == 0 ? hL : hR;
        if (f.w < .05 || h > .05)
            continue;
        vec2 a = i == 0 ? arms.xy : arms.zw;
        float far = smoothstep(.13, .25, length(uw - a)) * f.w, in1 = 1. - smoothstep(-px, px, h);
        col = mix(col, mix(fur, vec3(.985, .968, .918), .5 * far * smoothstep(.02, -.02, sb)),
                  in1 * smoothstep(.11, .20, length(uw - a)) * smoothstep(.3, .8, f.w));
        col = mix(col, INK, (1. - smoothstep(0., px * 1.5, abs(h) - .0055)) * far * smoothstep(.02, -.02, sb) * .8);
        // pads of a paw pressed to the glass
        if (f.z > .02) {
            vec2 q = uw - f.xy;
            float pd = length(q * vec2(1., 1.15) + vec2(0., .016)) - .036;
            for (int k = 0; k < 3; k++) {
                float z = float(k) - 1.;
                pd = min(pd, length(q - vec2(z * .043, .044 - .014 * abs(z))) - .0165);
            }
            col = mix(col, vec3(.95, .74, .69), (1. - smoothstep(-.005, .006, pd)) * .85 * f.z * in1);
        }
    }
    // feet: the same fur and painted shadow as the body, the belly's edge overlaps them from above
    for (int i = 0; i < 2; i++) {
        vec4 f = i == 0 ? footL : footR;
        vec2 F = i == 0 ? fL : fR;
        float s = i == 0 ? sole.x : sole.y;
        if (f.w < .05 || F.x > .05)
            continue;
        vec2 q = rot(f.z) * (uw - f.xy);
        float out0 = smoothstep(-px, px, sb), front = smoothstep(.45, .75, s);
        float vis = max((1. - smoothstep(-px, px, F.x)) * out0, (1. - smoothstep(-px, px, F.y)) * front);
        float l2 = dot(vec2(q.x / .17, q.y / .12), vec2(-.55, .60)) + w * 2. + .42;
        vec3 fc = vec3(.985, .968, .918);
        fc = mix(fc * vec3(.835, .845, .885), fc, smoothstep(.0, .10, l2));
        fc = mix(fc, fc * vec3(.86, .865, .90), (1. - smoothstep(.035, .05, sb + w * .2)) * (1. - front));
        fc *= 1. + (cloud(u * 31.) - .5) * .02;
        // the sole: pink pads like the inside of the ears
        if (s > .02) {
            float pd = length(vec2(q.x, (q.y + .035) * (1.12 + .5 * q.x * q.x)) / vec2(.082, .070)) - 1.;
            pd *= .07;
            for (int k = 0; k < 3; k++) {
                float z = float(k) - 1.;
                pd = min(pd, length(q - vec2(z * .088, .118 - .030 * abs(z))) - .028);
            }
            fc = mix(fc, vec3(.95, .74, .69), (1. - smoothstep(-.006, .008, pd)) * .85 * smoothstep(.25, .7, s));
        }
        // two strokes between the toes
        float tq = min(stroke(q, vec2(-.056, -.108), vec2(-.050, -.052), .0068),
                       stroke(q, vec2(.056, -.108), vec2(.050, -.052), .0068));
        fc = mix(fc, INK, (1. - smoothstep(-px, px, tq)) * .8 * (1. - smoothstep(.1, .4, s)));
        col = mix(col, fc, vis);
        col = mix(col, INK, (1. - smoothstep(0., px * 1.5, abs(F.y) - .0055)) * front * (1. - out0) * .85);
        col = mix(col, INK,
                  (1. - smoothstep(0., px * 1.5, abs(sb - .002) - .0055)) * (1. - smoothstep(-px, px, F.x)) *
                      (1. - front * (1. - smoothstep(-px, px, F.y))) * .8);
    }
    // the ink around all of him, thicker below on the right
    float ow = .0085 + .006 * smoothstep(-.5, .9, -u.y + u.x * .4) + .003 * cloud(u * 6.);
    col = mix(col, INK, smoothstep(-ow - px, -ow + px, sd - .002) * .9);
    return vec4(col * al, al);
}
`;

export const CODE = 'cogl_color_out = archeon(cogl_tex_coord_in[0].xy);';
