varying float vWorldY;
void main() {
    if (vWorldY <= 0.0) discard;
    gl_FragColor = vec4(1.0);
}
