uniform sampler2D uTexture;
uniform sampler2D uRefraction;
uniform sampler2D uSurface;
uniform sampler2D uFoamMask;    // top-down above/below water mask (1=above, 0=below)
uniform vec2 uResolution;
uniform float uTime;
varying vec2 vUv;
varying vec4 vClipPos;

#include "includes/normal.glsl"
#include "includes/caustic.glsl"

// Sample the straddle value at a UV: > 0 only where geometry crosses y=0.
// R = above-water fragment count, G = below-water. Both > 0 → waterline cross-section.
float sampleStraddle(vec2 uv) {
    vec2 rg = texture2D(uFoamMask, uv).rg;
    return min(rg.r, rg.g);
}

// 3x3 Sobel edge detection on the straddle disk.
// The edge of the disk is the projected waterline ring — correct for any shape, any height.
// foamUV is displaced by wave normals so the ring ripples with the surface.
float foamEdge(vec2 foamUV) {
    vec2 px = 1.0 / vec2(256.0);
    float tl = sampleStraddle(foamUV + vec2(-px.x,  px.y));
    float tc = sampleStraddle(foamUV + vec2( 0.0,   px.y));
    float tr = sampleStraddle(foamUV + vec2( px.x,  px.y));
    float ml = sampleStraddle(foamUV + vec2(-px.x,  0.0 ));
    float mr = sampleStraddle(foamUV + vec2( px.x,  0.0 ));
    float bl = sampleStraddle(foamUV + vec2(-px.x, -px.y));
    float bc = sampleStraddle(foamUV + vec2( 0.0,  -px.y));
    float br = sampleStraddle(foamUV + vec2( px.x, -px.y));
    float gx = -tl - 2.0*ml - bl + tr + 2.0*mr + br;
    float gy = -tl - 2.0*tc - tr + bl + 2.0*bc + br;
    return clamp(length(vec2(gx, gy)) * 3.0, 0.0, 1.0);
}

void main() {
    // Local-space normal from heightmap
    vec3 N = surfaceNormal(uResolution, vUv, uTexture);

    // World-space normal: mesh is rotation.x = -PI/2, so local (nx,ny,1) -> world (nx,1,-ny)
    vec3 N_world = normalize(vec3(N.x, 1.0, -N.y));

    // Screen-space UV from clip position, distorted by surface normal
    vec2 screenUV = (vClipPos.xy / vClipPos.w) * 0.5 + 0.5;
    vec2 distorted = clamp(screenUV + N.xy * 0.06, 0.001, 0.999);
    vec4 refractionSample = texture2D(uRefraction, distorted);

    // Start with pool blue as the base — refraction adds detail, can't make it grey
    vec3 poolBlue = vec3(0.0, 0.48, 0.82);
    vec3 bgColor  = poolBlue;

    // Blend refracted scene on top as subtle depth/colour variation
    bgColor = mix(bgColor, refractionSample.rgb, refractionSample.a * 0.25);

    // Caustics — kept subtle
    float c = caustic(vUv + N.xy * 0.3, uTime);
    bgColor += vec3(1.0, 0.95, 0.8) * c * 0.04;

    // Phong specular — light from negative Z so its reflection aims toward the camera (+Z)
    vec3 lightDir = normalize(vec3(0.0, 2.0, -1.0));
    vec3 viewDir  = normalize(vec3(0.0, 1.25, 1.25));
    float spec = pow(max(dot(reflect(-lightDir, N_world), viewDir), 0.0), 40.0);

    vec3 col = bgColor + vec3(spec * 0.8);

    // Surface overlay — slow drift + wave-normal distortion, blended by texture alpha
    vec2 surfUV = vUv + N.xy * 0.02;
    vec4 surf = texture2D(uSurface, surfUV);
    col = mix(col, surf.rgb, surf.a * 0.85);

    // Waterline foam ring via edge detection on the top-down above/below mask.
    // Offset the sample UV by the surface normal so the ring is displaced by waves —
    // the foam appears to drift and ripple with the water surface motion.
    vec2 foamUV = vUv + N.xy * 0.025;
    float foam = foamEdge(foamUV);
    col = mix(col, vec3(0.95, 0.97, 1.0), foam * 0.22);

    // Specular drives opacity up toward 1 at highlights; base water is semi-transparent
    float alpha = 0.6 + spec * 0.4;
    gl_FragColor = vec4(col, alpha);
}
