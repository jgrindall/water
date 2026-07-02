/*
* Normal calculation function for the water surface, based on the heightmap texture.
* Uses central differences to compute the normal vector from neighboring height values.
*/    

vec3 surfaceNormal(vec2 uResolution, vec2 vUv, sampler2D heightTexture) {
    vec2 px = 1.0 / uResolution;
    vec2 left = vUv + vec2(-px.x, 0.0);
    vec2 right = vUv + vec2(px.x, 0.0);
    vec2 down = vUv + vec2(0.0, -px.y);
    vec2 up = vUv + vec2(0.0, px.y);
    
    float hL = texture2D(heightTexture, left).r;
    float hR = texture2D(heightTexture, right).r;
    float hD = texture2D(heightTexture, down).r;
    float hU = texture2D(heightTexture, up).r;

    return normalize(vec3((hL - hR) * 8.0, (hD - hU) * 8.0, 1.0));
}