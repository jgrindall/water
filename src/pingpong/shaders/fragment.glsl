uniform sampler2D uCurrent;
uniform sampler2D uPrevious;
uniform vec2 uMousePos;
uniform float uMouseDown;
uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uObjSplashes[4]; // xy = UV pos, z = strength
uniform int uObjSplashCount;
varying vec2 vUv;

float getWind(vec2 uv) {
    return sin(uv.x * 12.0 + uTime * 2.2) * 0.0005
         + sin(uv.y *  9.0 + uTime * 1.8) * 0.0004;
}

void main() {
    // One-pixel step in UV space for sampling cardinal neighbours
    vec2 px = vec2(1.0 / uResolution.x, 1.0 / uResolution.y);

    // Read height from both history frames (red channel = greyscale height)
    float cur  = texture2D(uCurrent, vUv).r;
    float prev = texture2D(uPrevious, vUv).r;

    // Sample the four cardinal neighbours of the current frame
    float top    = texture2D(uCurrent, vUv + vec2( 0.0,  -px.y)).r;
    float right  = texture2D(uCurrent, vUv + vec2( px.x,  0.0 )).r;
    float bottom = texture2D(uCurrent, vUv + vec2( 0.0,   px.y)).r;
    float left   = texture2D(uCurrent, vUv + vec2(-px.x,  0.0 )).r;

    // Discrete 2-D wave equation: h(t+1) = 2·h(t) - h(t-1) + c²·∇²h(t)
    
    // c² < 0.5 for stability
    float c = 0.5;
    float laplacian = top + right + bottom + left - 4.0 * cur;
    float h = 2.0 * cur - prev + 0.5 * laplacian;

    // Attenuate: stronger damping near edges to absorb wall reflections
    float edge = smoothstep(0.0, 0.08, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
    h = (h - 0.5) * mix(0.85, 0.975, edge) + 0.5;

    // Wind: two additive sines that each oscillate clearly around 0
    h += getWind(vUv);

    // Oscillating brush: drives a ripple rather than just lifting the surface
    if (uMouseDown > 0.0) {
        float dist = length(vUv - uMousePos);
        float osc  = sin(uTime * 10.0) * 0.005;
        h += smoothstep(0.05 + osc, 0.0, dist * 2.5);
    }

    for (int i = 0; i < 4; i++) {
        if (i >= uObjSplashCount) break;
        float d = length(vUv - uObjSplashes[i].xy);
        h += smoothstep(0.05, 0.0, d) * uObjSplashes[i].z;
    }

    h = clamp(h, 0.0, 1.0);

    // Store as greyscale — display shader reads .r to get height
    gl_FragColor = vec4(h, h, h, 1.0);
}
