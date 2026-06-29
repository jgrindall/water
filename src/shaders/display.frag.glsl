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



// 3×3 box blur on a single texture — smooths and widens thin rings.
float boxBlur(sampler2D tex, vec2 uv, float d) {
    float s = 0.0;
    for (int x = -1; x <= 1; x++)
        for (int y = -1; y <= 1; y++)
            s += texture2D(tex, uv + vec2(float(x), float(y)) * d).r;
    return s / 9.0;
}

void main() {
    // Local-space normal from heightmap
    vec3 N = surfaceNormal(uResolution, vUv, uTexture);

    // World-space normal: mesh is rotation.x = -PI/2, so local (nx,ny,1) -> world (nx,1,-ny)
    vec3 N_world = normalize(vec3(N.x, 1.0, -N.y));

    // Screen-space UV from clip position, distorted by surface normal
    vec2 screenUV = (vClipPos.xy / vClipPos.w) * 0.5 + 0.5;
    vec2 distorted = clamp(screenUV + N.xy * 0.12, 0.001, 0.999);

    // Chromatic aberration — R shifts outward, B inward along the refraction normal
    vec4 refractionSample;
    refractionSample.r = texture2D(uRefraction, clamp(screenUV + N.xy * 0.16, 0.001, 0.999)).r;
    refractionSample.g = texture2D(uRefraction, distorted).g;
    refractionSample.b = texture2D(uRefraction, clamp(screenUV + N.xy * 0.08, 0.001, 0.999)).b;
    refractionSample.a = texture2D(uRefraction, distorted).a;

    // Depth tint — troughs darker, crests brighter
    float height = texture2D(uTexture, vUv).r;
    float deepness = clamp((0.5 - height) * 8.0, 0.0, 1.0);
    vec3 poolBlue = mix(vec3(0.0, 0.48, 0.82), vec3(0.0, 0.22, 0.55), deepness);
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

    // Fresnel — surface becomes more reflective/sky-tinted at grazing angles
    float fresnel = pow(1.0 - max(dot(N_world, viewDir), 0.0), 3.0);

    vec3 col = bgColor + vec3(spec * 0.8);
    col = mix(col, vec3(0.72, 0.88, 1.0), fresnel * 0.35);

    // Surface overlay — slow drift + wave-normal distortion, blended by texture alpha
    vec2 surfUV = vUv + N.xy * 0.02;
    vec4 surf = texture2D(uSurface, surfUV);
    col = mix(col, surf.rgb, surf.a * 0.85);

    // Blur each mask independently then intersect — bridges the gap between
    // the thin above/below rings and avoids diamond artifacts from dilation.
    vec2 foamUV = vUv + N.xy * 0.025;
    float d = 3.0 / 512.0;
    float foam = step(0.005, boxBlur(uFoamAbove, foamUV, d) * boxBlur(uFoamBelow, foamUV, d));
    col = mix(col, vec3(1.0, 1.0, 1.0), foam * 0.45);

    // Crest foam — whiten the tips of high waves
    float crestFoam = smoothstep(0.555, 0.63, height);
    col = mix(col, vec3(1.0), crestFoam * 0.3);

    // Specular drives opacity up toward 1 at highlights; base water is semi-transparent
    float alpha = 1.0 + spec * 0.5;
    gl_FragColor = vec4(col, alpha);
}
