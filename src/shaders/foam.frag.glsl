varying float vWorldY;
void main() {
    // R=1 for above-water faces, G=1 for below-water faces.
    // With additive blending these accumulate; a pixel with both
    // R>0 and G>0 is the waterline cross-section.
    gl_FragColor = vec4(
        vWorldY > 0.0 ? 1.0 : 0.0,
        vWorldY < 0.0 ? 1.0 : 0.0,
        0.0, 1.0
    );
}
