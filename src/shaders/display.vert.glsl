uniform sampler2D uTexture;
uniform float uDisplacementScale;
varying vec2 vUv;

void main() {
    vUv = uv;

    // Shift height from [0,1] to [-0.5, 0.5] so neutral water sits flat
    float h = texture2D(uTexture, uv).r - 0.5;

    // Displace along the mesh's local normal (Z before the model rotation is applied)
    vec3 displaced = position + normal * h * uDisplacementScale;

    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(displaced, 1.0);
}
