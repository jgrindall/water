#include "noise.glsl"

// Caustic light-focusing pattern for the water floor.
float caustic(vec2 uv, float time) {
    float n1 = snoise(uv * 4.0 + vec2(time * 0.3,  time * 0.2));
    float n2 = snoise(uv * 8.0 - vec2(time * 0.15, time * 0.4));
    return pow(max(0.0, 1.0 - abs(n1 + n2 * 0.5)), 3.0);
}
