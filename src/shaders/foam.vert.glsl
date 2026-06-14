varying float vWorldY;
void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldY    = world.y;
    gl_Position = projectionMatrix * viewMatrix * world;
}
