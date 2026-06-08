uniform sampler2D uTexture;
uniform float uDisplacementScale;
varying vec2 vUv;
varying vec4 vClipPos;

void main() {
    vUv = uv;

    float h = texture2D(uTexture, uv).r - 0.5;
    vec3 displaced = position + normal * h * uDisplacementScale;

    vClipPos = projectionMatrix * viewMatrix * modelMatrix * vec4(displaced, 1.0);
    gl_Position = vClipPos;
}
