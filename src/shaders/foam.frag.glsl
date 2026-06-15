varying float vWorldY;
void main() {
    // R=1 for above-water faces, G=1 for below-water faces.
    // With additive blending these accumulate; a pixel with both
    // R>0 and G>0 is the waterline cross-section.

    float red = vWorldY > 0.0 ? 1.0 : 0.0;
    float green = vWorldY < 0.0 ? 1.0 : 0.0;
    float blue = 0.0;

    gl_FragColor = vec4(red, green, blue, 1.0);
}
