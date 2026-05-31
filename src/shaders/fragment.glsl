uniform sampler2D uCurrent;   // h(t-1) — most recently written frame
uniform sampler2D uPrevious;  // h(t-2) — frame before that
uniform vec2 uMousePos;
uniform float uMouseDown;
uniform vec2 uResolution;
uniform float uTime;
varying vec2 vUv;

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
    // c² = 0.5 keeps the simulation stable (blows up above 0.5 in 2D)
    float laplacian = top + right + bottom + left - 4.0 * cur;
    float h = 2.0 * cur - prev + 0.5 * laplacian;

    // Attenuate: nudge h back toward neutral (0.5) each frame to drain energy
    h = (h - 0.5) * 0.985 + 0.5;

    // Oscillating brush: drives a ripple rather than just lifting the surface
    if (uMouseDown > 0.0) {
        float dist = length(vUv - uMousePos);
        float osc  = sin(uTime * 10.0) * 0.005;
        h += smoothstep(0.05 + osc, 0.0, dist * 2.5);
    }

    h = clamp(h, 0.0, 1.0);

    // Store as greyscale — display shader reads .r to get height
    gl_FragColor = vec4(h, h, h, 1.0);
}
