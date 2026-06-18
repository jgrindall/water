uniform sampler2D uTexture;
uniform sampler2D uRefraction;
uniform sampler2D uSurface;
uniform sampler2D uFoamAbove;   // white where geometry is above water (worldY > 0)
uniform sampler2D uFoamBelow;   // white where geometry is below water (worldY < 0)
uniform vec2 uResolution;
uniform float uTime;
varying vec2 vUv;
varying vec4 vClipPos;

#include "includes/normal.glsl"
#include "includes/caustic.glsl"



float straddle(vec2 uv) {
    return min(texture2D(uFoamAbove, uv).r, texture2D(uFoamBelow, uv).r);
}

float straddleDilated(vec2 uv, float d) {
    return max(max(straddle(uv + vec2( d,  0)),
                   straddle(uv + vec2(-d,  0))),
               max(straddle(uv + vec2( 0,  d)),
                   straddle(uv + vec2( 0, -d))));
}

void main() {
    // Local-space normal from heightmap
    vec3 N = surfaceNormal(uResolution, vUv, uTexture);

    // World-space normal: mesh is rotation.x = -PI/2, so local (nx,ny,1) -> world (nx,1,-ny)
    vec3 N_world = normalize(vec3(N.x, 1.0, -N.y));

    // Screen-space UV from clip position, distorted by surface normal
    vec2 screenUV = (vClipPos.xy / vClipPos.w) * 0.5 + 0.5;
    vec2 distorted = clamp(screenUV + N.xy * 0.12, 0.001, 0.999);
    vec4 refractionSample = texture2D(uRefraction, distorted);

    // Start with pool blue as the base — refraction adds detail, can't make it grey
    vec3 poolBlue = vec3(0.0, 0.48, 0.82);
    vec3 bgColor  = poolBlue;

    // Blend refracted (underwater-only) scene — more weight so submerged objects show through
    bgColor = mix(bgColor, refractionSample.rgb, refractionSample.a * 0.6);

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
    // Dilate the straddle disk by taking the max over a small radius.
    // Increase `d` to make the foam thicker.
    // straddle > 0 only where geometry crosses y=0 (the waterline cross-section).
    float foam = step(0.01, straddleDilated(foamUV, 2.0 / 256.0));
    col = mix(col, vec3(0.95, 0.97, 1.0), foam * 0.22);

    // Specular drives opacity up toward 1 at highlights; base water is semi-transparent
    float alpha = 1.0 + spec * 0.5;
    gl_FragColor = vec4(col, alpha);
}
