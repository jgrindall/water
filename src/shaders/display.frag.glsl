#include "includes/caustic.glsl"

uniform sampler2D uTexture;
uniform vec2 uResolution;
uniform float uTime;
varying vec2 vUv;

vec3 surfaceNormal() {
    vec2 px = 1.0 / uResolution;
    float hL = texture2D(uTexture, vUv + vec2(-px.x,  0.0)).r;
    float hR = texture2D(uTexture, vUv + vec2( px.x,  0.0)).r;
    float hD = texture2D(uTexture, vUv + vec2( 0.0, -px.y)).r;
    float hU = texture2D(uTexture, vUv + vec2( 0.0,  px.y)).r;
    return normalize(vec3((hL - hR) * 8.0, (hD - hU) * 8.0, 1.0));
}

void main() {
    vec3 N = surfaceNormal();

    // Refraction: slide the background UV by the surface slope
    vec2 bgUv = vUv + N.xy * 0.04;

    // Tiled grid
    vec2 tile = fract(bgUv * 6.0);
    float gridLine = step(0.94, max(tile.x, tile.y));
    vec3 bgColor = mix(vec3(0.12, 0.25, 0.5), vec3(0.3, 0.55, 0.85), gridLine);

    // Caustics baked into the background
    float c = caustic(bgUv, uTime);
    bgColor += vec3(1.0, 0.92, 0.7) * c * 0.0;

    // Specular
    vec3 lightDir = normalize(vec3(0.5, 1.0, 2.0));
    float spec = pow(max(dot(reflect(-lightDir, N), vec3(0.0, 0.0, 1.0)), 0.0), 100.0);

    gl_FragColor = vec4(bgColor + vec3(spec * 1.5), 1.0);
}
