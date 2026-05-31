


### Tasks
- [ ] Remove Water2
- [ ] Create 3 `WebGLRenderTarget`s — `rtA`, `rtB`, `rtC` (FloatType)
- [ ] Create `simScene` + `OrthographicCamera(-1, 1, 1, -1, 0, 1)`
- [ ] Write wave equation fragment shader (see below)
- [ ] Create fullscreen quad in simScene with sim shader material
- [ ] Create `displayScene` with subdivided `PlaneGeometry(4, 4, 128, 128)`
- [ ] Write display vertex shader — displace Z by heightmap, compute normals
- [ ] Write display fragment shader — basic Phong lighting
- [ ] Add mouse raycasting against invisible plane at `y=0`
- [ ] Map mouse hit world XZ → UV → pass to sim shader
- [ ] Add debug quad in corner showing raw heightmap texture

### Three render targets — ping-pong rotation
```typescript
// Each frame:
simMat.uniforms.uCurrent.value  = rtA.texture   // read
simMat.uniforms.uPrevious.value = rtB.texture   // read prev

renderer.setRenderTarget(rtC)                   // write
renderer.render(simScene, simCamera)

[rtA, rtB, rtC] = [rtC, rtA, rtB]              // rotate

displayMat.uniforms.uHeightmap.value = rtA.texture  // display latest
renderer.setRenderTarget(null)
renderer.render(displayScene, displayCamera)
```

### Wave equation shader (simFrag)
```glsl
uniform sampler2D uCurrent;
uniform sampler2D uPrevious;
uniform vec2      uResolution;
uniform float     uViscosity;    // 0.985 default
uniform vec2      uMousePos;
uniform float     uMouseDown;
uniform float     uMouseSize;   // 0.04 default

varying vec2 vUv;

void main() {
    vec2 px = 1.0 / uResolution;

    float h     = texture2D(uCurrent,  vUv).r;
    float hPrev = texture2D(uPrevious, vUv).r;
    float t = texture2D(uCurrent, vUv + vec2(0,  px.y)).r;
    float b = texture2D(uCurrent, vUv - vec2(0,  px.y)).r;
    float r = texture2D(uCurrent, vUv + vec2( px.x, 0)).r;
    float l = texture2D(uCurrent, vUv - vec2( px.x, 0)).r;

    float newH = (t + b + r + l) * 0.5 - hPrev;
    newH *= uViscosity;

    if (uMouseDown > 0.5) {
        float d = length(vUv - uMousePos);
        float impulse = max(0.0, 1.0 - d / uMouseSize);
        newH += impulse * impulse * 0.3;
    }

    gl_FragColor = vec4(newH, 0.0, 0.0, 1.0);
}
```

### Display vertex shader
```glsl
uniform sampler2D uHeightmap;
uniform float     uDispScale;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;

void main() {
    vUv = uv;
    float h  = texture2D(uHeightmap, uv).r;
    vec3  pos = position;
    pos.y    += h * uDispScale;

    float e  = 1.0 / 128.0;
    float hL = texture2D(uHeightmap, uv + vec2(-e, 0)).r;
    float hR = texture2D(uHeightmap, uv + vec2( e, 0)).r;
    float hD = texture2D(uHeightmap, uv + vec2(0, -e)).r;
    float hU = texture2D(uHeightmap, uv + vec2(0,  e)).r;

    vNormal   = normalMatrix * normalize(vec3(
        (hL - hR) * uDispScale * 12.0,
        1.0,
        (hD - hU) * uDispScale * 12.0
    ));
    vWorldPos = (modelMatrix * vec4(pos, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
```

### Notes
- Mouse UV: `x = clientX / innerWidth`, `y = 1.0 - clientY / innerHeight` (flip Y)
- `SIM_RES = 512` — fixed, never changes with window resize
- Display plane is `PlaneGeometry(4, 4, 128, 128)` rotated `-Math.PI/2`

---

## Episode 4 — PingPongFluidMaterial Class

**Goal:** Identical result. Main file goes from ~120 lines of sim setup to ~10.

### Tasks
- [ ] Create `PingPongFluidMaterial extends THREE.ShaderMaterial`
- [ ] Constructor owns: 3 render targets, sim scene, sim camera, sim quad
- [ ] `tick(renderer: THREE.WebGLRenderer)` — runs sim pass, rotates targets
- [ ] `splash(u: number, v: number, size?: number)` — inject impulse
- [ ] `clearSplash()` — zero mouse uniform
- [ ] Setters: `viscosity`, `dispScale`, `color`
- [ ] `dispose()` — disposes all 3 render targets + materials
- [ ] Refactor `ThreeScene.ts` to use new class

### Interface
```typescript
export class PingPongFluidMaterial extends THREE.ShaderMaterial {
    constructor(resolution = 512)
    tick(renderer: THREE.WebGLRenderer): void
    splash(u: number, v: number, size?: number): void
    clearSplash(): void
    set viscosity(v: number)
    set dispScale(v: number)
    set color(c: THREE.Color)
    dispose(): void
}
```

### Usage after refactor
```typescript
const material = new PingPongFluidMaterial(512)
const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4, 128, 128),
    material
)
waterMesh.rotation.x = -Math.PI / 2

// Animation loop:
material.tick(renderer)

// Mouse:
onMouseMove = (u, v) => material.splash(u, v, 0.04)
onMouseUp   = ()     => material.clearSplash()
```

---

## Episode 5 — Tray Walls + Boundary Conditions

**Goal:** Waves bounce off walls with damping. Tray looks like a real container.

### Tasks
- [ ] Add wall damping at UV edges in sim shader
- [ ] Improve tray geometry — visible walls with thickness
- [ ] Add tray floor material (subtle texture or colour)
- [ ] Expose `wallDamping` setter on `PingPongFluidMaterial`

### Wall damping in sim shader
```glsl
// Near edges, attenuate wave energy
float margin = 0.04;
float ex = min(vUv.x, 1.0 - vUv.x) / margin;
float ey = min(vUv.y, 1.0 - vUv.y) / margin;
float edge = clamp(min(ex, ey), 0.0, 1.0);
newH *= edge;
```

### Notes
- `margin = 0.04` = 4% of sim width absorbs energy
- Larger margin = more damping at walls, less ringing
- Show tuning live: `viscosity` 0.98 vs 0.999

---

## Episode 6 — Floating Sphere

**Goal:** Sphere bobs on the water surface, responding to waves.

### Tasks
- [ ] Add `SphereGeometry` to display scene
- [ ] Each frame: read heightmap at sphere's XZ UV position
- [ ] Set `sphere.position.y = waterY + sampledHeight * dispScale + sphereRadius`
- [ ] Add light vertical damping to prevent jitter
- [ ] Verify sphere responds to mouse-created waves

### Height readback
```typescript
const buf = new Float32Array(4)
const u   = sphere.position.x / simBounds + 0.5
const v   = sphere.position.z / simBounds + 0.5
const px  = Math.floor(u * SIM_RES)
const py  = Math.floor(v * SIM_RES)
renderer.readRenderTargetPixels(currentRT, px, py, 1, 1, buf)
const h = buf[0]
sphere.position.y = waterY + h * dispScale + sphereRadius
```

### Notes
- `readRenderTargetPixels` for 1 pixel is acceptable — stall is tiny
- For multiple objects, read all in one batch if possible
- `sphereRadius` offset keeps sphere sitting ON the surface not IN it

---

## Episode 7 — Forced Splash on Drop (Option A)

**Goal:** Dropping the sphere creates a visible splash. Picking it up too.

### Tasks
- [ ] Add click to pick up / release sphere
- [ ] On pick up: small impulse at sphere position
- [ ] On drop: larger impulse at sphere position
- [ ] Add slight random position offset — splashes never identical
- [ ] Add `forceSplash(u, v, strength, size)` to `PingPongFluidMaterial`

### Implementation
```typescript
forceSplash(u: number, v: number, strength: number, size: number) {
    this.simMat.uniforms.uMousePos.value.set(u, v)
    this.simMat.uniforms.uMouseSize.value    = size
    this.simMat.uniforms.uSplashStr.value    = strength
    this.simMat.uniforms.uForceSplash.value  = 1
    // Clear after one frame in tick()
}
```

```typescript
// In scene:
const jitter = () => (Math.random() - 0.5) * 0.01
onPickUp = () => material.forceSplash(u + jitter(), v + jitter(), 0.6, 0.04)
onDrop   = () => material.forceSplash(u + jitter(), v + jitter(), 1.0, 0.07)
```

---

## Episode 8 — Wake from Movement (Option B)

**Goal:** Dragging the sphere leaves a ripple trail. Speed-proportional.

### Tasks
- [ ] Track `prevSpherePos` each frame
- [ ] Compute velocity vector and speed
- [ ] Inject impulse at trailing edge point
- [ ] Scale impulse size and strength by speed
- [ ] Show V-wake — optional: two offset trailing injection points

### Implementation
```typescript
const vel   = new THREE.Vector3().subVectors(sphere.position, prevPos)
const speed = vel.length()

if (speed > 0.001) {
    const trailing = sphere.position.clone()
        .sub(vel.normalize().multiplyScalar(sphereRadius * 0.8))

    const u = trailing.x / simBounds + 0.5
    const v = trailing.z / simBounds + 0.5
    material.forceSplash(u, v, speed * 0.25, sphereRadius / simBounds)
}
prevPos.copy(sphere.position)
```

---

## Episode 9 — Depth Mask Basics

**Goal:** Render target showing sphere silhouette from above. Debug view only — nothing in sim yet.

### Tasks
- [ ] Create `maskTarget` — `WebGLRenderTarget(256, 256)`, `RedFormat`
- [ ] Create `orthoCamera` — top-down, frustum matching sim world bounds
- [ ] Create `whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff })`
- [ ] Create `clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), waterY)`
- [ ] Each frame: render mask (see below)
- [ ] Display `maskTarget.texture` on debug quad
- [ ] Verify UV alignment — move sphere, confirm mask moves correctly

### Mask render (each frame)
```typescript
scene.overrideMaterial  = whiteMat
renderer.clippingPlanes = [clipPlane]
renderer.setRenderTarget(maskTarget)
renderer.render(displayScene, orthoCamera)
renderer.clippingPlanes = []
scene.overrideMaterial  = null
renderer.setRenderTarget(null)
```

### Ortho camera setup
```typescript
const S = simBounds / 2   // e.g. 2.0
const orthoCamera = new THREE.OrthographicCamera(-S, S, S, -S, 0.01, 20)
orthoCamera.position.set(0, 10, 0)
orthoCamera.lookAt(0, 0, 0)
```

### UV alignment check
```
Mask UV (0,0) = world (-simBounds/2, -, -simBounds/2)
Mask UV (1,1) = world (+simBounds/2, -, +simBounds/2)
Sim  UV (0,0) = same world position
```
If they don't match, the boundary will appear offset from the object. Test with sphere at origin — mask circle should be centred.

### Notes
- Water mesh must be excluded from the mask render — set `waterMesh.layers` or temporarily hide it
- `RedFormat` render target — only R channel needed, saves memory

---

## Episode 10 — Mask Delta Waves (Option C)

**Goal:** Moving the sphere generates waves at its boundary. Lifting it out creates suck-and-rebound.

### Tasks
- [ ] Add second mask render target `maskPrevious`
- [ ] Each frame: before rendering new mask, copy current → previous
- [ ] Pass both to sim shader as uniforms
- [ ] In sim shader: compute delta, inject displacement
- [ ] Zero velocity inside solid mask region
- [ ] Ping-pong mask targets each frame
- [ ] Test: lift sphere out slowly — watch the suck-rebound

### Mask ping-pong
```typescript
// Each frame — swap before rendering new mask
[maskCurrent, maskPrevious] = [maskPrevious, maskCurrent]

scene.overrideMaterial  = whiteMat
renderer.clippingPlanes = [clipPlane]
renderer.setRenderTarget(maskCurrent)
renderer.render(displayScene, orthoCamera)
// ... restore
```

### Sim shader addition
```glsl
uniform sampler2D uMaskCurrent;
uniform sampler2D uMaskPrevious;

float maskNow  = texture2D(uMaskCurrent,  vUv).r;
float maskPrev = texture2D(uMaskPrevious, vUv).r;
float delta    = maskNow - maskPrev;

// delta > 0: object moved in — push wave out
// delta < 0: object moved out — suck inward, rebound
newH += delta * 0.5;

// No waves inside solid
if (maskNow > 0.5) newH = 0.0;
```

### Notes
- Delta only fires when boundary moves — stationary object = zero delta = no waves. Correct.
- Wave strength is automatically speed-proportional — more delta per frame = faster movement

---

## Episode 11 — Directional Bow Waves (Option D)

**Goal:** Moving sphere creates bow wave on leading face, depression on trailing face.

### Tasks
- [ ] Pass sphere world velocity as `vec2` uniform (`uObjectVel`)
- [ ] Pass sphere UV position as `vec2` uniform (`uObjectPos`)
- [ ] Add directional injection to sim shader
- [ ] Combine with episode 10 — they stack

### JS — update uniforms each frame
```typescript
const vel = new THREE.Vector3().subVectors(sphere.position, prevPos)
simMat.uniforms.uObjectVel.value.set(
    vel.x / simBounds,
    vel.z / simBounds
)
simMat.uniforms.uObjectPos.value.set(
    sphere.position.x / simBounds + 0.5,
    sphere.position.z / simBounds + 0.5
)
```

### Sim shader addition
```glsl
uniform vec2 uObjectVel;
uniform vec2 uObjectPos;

vec2  toCell    = vUv - uObjectPos;
float dist      = length(toCell);
float influence = smoothstep(0.12, 0.0, dist);

// Positive on leading face, negative on trailing
float proj = dot(normalize(toCell), normalize(uObjectVel + vec2(0.0001)));
newH += proj * length(uObjectVel) * influence * 0.4;
```

### Notes
- Guard against zero-length velocity with `+ vec2(0.0001)` before normalising
- Combine A + B + C + D — all fire together based on object state

---

## Episode 12 — Add a Cube, Density Presets

**Goal:** Cube floats alongside sphere. Different densities = different float heights.

### Tasks
- [ ] Add `BoxGeometry` cube to display scene
- [ ] Define `ObjectPhysics` interface
- [ ] Implement density presets
- [ ] Compute equilibrium Y from density
- [ ] Show presets changing live

### Types
```typescript
interface ObjectPhysics {
    mass:    number    // kg (arbitrary units)
    volume:  number    // m³ (approximate from bounding box)
    density: number    // mass / volume — drives float height
    velocityY: number  // current vertical velocity
}

const PRESETS: Record<string, Partial<ObjectPhysics>> = {
    wood:   { density: 0.50 },  // floats — 50% above surface
    ice:    { density: 0.92 },  // barely floats — 8% above surface
    rubber: { density: 1.15 },  // sinks slowly
    stone:  { density: 2.60 },  // sinks fast
    metal:  { density: 7.80 },  // sinks immediately
}

const FLUID_DENSITY = 1.0
```

### Equilibrium height
```typescript
// For a box of height H:
const submergedFraction = Math.min(physics.density / FLUID_DENSITY, 1.0)
const equilibriumY = waterY
    + objectHeight * (1.0 - submergedFraction)
    - objectHeight * 0.5
```

---

## Episode 13 — Sinking and Settling

**Goal:** Objects fall into water, sink/float to correct depth, dampen. Waves from vertical motion.

### Tasks
- [ ] Give each object a `velocityY` property (starts at 0)
- [ ] Each frame: compute net vertical force
- [ ] Integrate velocity, apply fluid drag
- [ ] Clamp to tray floor
- [ ] Inject splash proportional to `|velocityY|`
- [ ] Show wood bouncing slightly, stone dropping fast

### Physics update (per object, per frame)
```typescript
function updateObjectPhysics(
    obj: THREE.Object3D,
    physics: ObjectPhysics,
    submergedFraction: number,
    dt: number
) {
    const GRAVITY = 9.8
    const DRAG    = 0.88    // fluid resistance per frame

    const weight   = physics.mass * GRAVITY
    const buoyancy = FLUID_DENSITY * physics.volume * submergedFraction * GRAVITY
    const netForce = buoyancy - weight

    physics.velocityY += (netForce / physics.mass) * dt
    physics.velocityY *= DRAG
    obj.position.y    += physics.velocityY * dt

    // Tray floor clamp
    obj.position.y = Math.max(FLOOR_Y + halfHeight, obj.position.y)

    // Wave injection from vertical movement
    if (Math.abs(physics.velocityY) > 0.01) {
        const u = obj.position.x / simBounds + 0.5
        const v = obj.position.z / simBounds + 0.5
        material.forceSplash(u, v, Math.abs(physics.velocityY) * 0.06, 0.05)
    }
}
```

### Getting submergedFraction
```typescript
// From mask pixel count — read maskCurrent once per frame
function getSubmergedFraction(
    maskData: Uint8Array,
    objBoundsUV: { x: number, y: number, w: number, h: number },
    res: number
): number {
    let solidCount = 0, totalCount = 0
    const x0 = Math.floor(objBoundsUV.x * res)
    const x1 = Math.ceil((objBoundsUV.x + objBoundsUV.w) * res)
    const y0 = Math.floor(objBoundsUV.y * res)
    const y1 = Math.ceil((objBoundsUV.y + objBoundsUV.h) * res)
    for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
            if (maskData[(y * res + x) * 4] > 128) solidCount++
            totalCount++
        }
    }
    return totalCount > 0 ? solidCount / totalCount : 0
}
```

---

## Episode 14 — Fluid Level Rises (Archimedes)

**Goal:** Water level visibly rises when objects are placed in the tray. Drops when removed.

### Tasks
- [ ] Track total submerged volume each frame
- [ ] Compute from mask pixel count across all objects
- [ ] Raise `waterY` by `submergedVolume / trayArea`
- [ ] Update clip plane Y to match new `waterY`
- [ ] Update ortho camera near plane to match
- [ ] Add a water level marker on tray wall (thin line mesh)
- [ ] Show the effect live — place objects, watch level rise

### Water level calculation
```typescript
// Each frame after reading mask:
const maskData = new Uint8Array(MASK_RES * MASK_RES * 4)
renderer.readRenderTargetPixels(maskCurrent, 0, 0, MASK_RES, MASK_RES, maskData)

let solidPixels = 0
for (let i = 0; i < maskData.length; i += 4) {
    if (maskData[i] > 128) solidPixels++
}

const solidFraction   = solidPixels / (MASK_RES * MASK_RES)
const submergedVolume = solidFraction * trayArea * avgSubmergedDepth
const levelRise       = submergedVolume / trayArea

waterY = BASE_WATER_Y + levelRise

// Update clip plane and camera to match
clipPlane.constant = waterY
orthoCamera.position.y = waterY + 10
```

### Notes
- `avgSubmergedDepth` — approximate, use average object height × submergedFraction
- For correctness: track each object's submerged depth separately and sum
- The effect is subtle but very satisfying — especially when dropping a heavy object

---

## Refraction pass (needed from episode 3 onwards for good visuals)

The water won't look convincing until the tray floor and objects appear through it correctly. This pass should be added in episode 3 and improved over the series.

### Setup
```typescript
const refractionTarget = new THREE.WebGLRenderTarget(512, 512, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
})
```

### Each frame (before sim pass)
```typescript
waterMesh.visible       = false
renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), waterY)]
renderer.setRenderTarget(refractionTarget)
renderer.render(displayScene, displayCamera)
renderer.clippingPlanes = []
waterMesh.visible       = true
renderer.setRenderTarget(null)
```

### In water fragment shader
```glsl
uniform sampler2D uRefraction;

// Distort UV by surface normal
vec2 distortedUV = vUv + normal.xz * 0.05;
distortedUV      = clamp(distortedUV, 0.001, 0.999);
vec4 below       = texture2D(uRefraction, distortedUV);
```

---

## Waterline junction (needed from episode 6 onwards)

Once objects are in the water the flat clip edge looks wrong. Add this to the object material shader.

### Drive clip by heightmap (most important fix)
```glsl
// Object fragment shader
vec2  objUV         = vec2(vWorldPos.x / simBounds + 0.5, vWorldPos.z / simBounds + 0.5);
float localWaterH   = texture2D(uHeightmap, objUV).r * dispScale + waterY;
float distToWater   = vWorldPos.y - localWaterH;

// Soft fade instead of hard clip
float alpha = smoothstep(-0.02, 0.02, distToWater);

// Caustic ring at junction
float junction = 1.0 - smoothstep(0.0, 0.03, abs(distToWater));
col += vec3(0.8, 0.95, 1.0) * junction * 0.5;

gl_FragColor = vec4(col, alpha);
```

---

## DebugViewer utility

Useful throughout episodes 9–14 for inspecting render targets.

```typescript
class DebugViewer {
    private canvases = new Map<string, HTMLCanvasElement>()

    show(name: string, rt: THREE.WebGLRenderTarget, renderer: THREE.WebGLRenderer) {
        if (!this.canvases.has(name)) {
            const c = document.createElement('canvas')
            c.width = c.height = rt.width
            c.style.cssText = `position:fixed;width:160px;height:160px;
                border:1px solid lime;z-index:9999;bottom:0;
                left:${this.canvases.size * 170}px;image-rendering:pixelated`
            c.title = name
            document.body.appendChild(c)
            this.canvases.set(name, c)
        }

        const buf = new Uint8Array(rt.width * rt.height * 4)
        renderer.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, buf)

        const canvas = this.canvases.get(name)!
        const ctx    = canvas.getContext('2d')!
        const img    = ctx.createImageData(rt.width, rt.height)

        for (let y = 0; y < rt.height; y++) {
            for (let x = 0; x < rt.width; x++) {
                const src = ((rt.height - 1 - y) * rt.width + x) * 4
                const dst = (y * rt.width + x) * 4
                img.data[dst]     = buf[src]
                img.data[dst + 1] = buf[src + 1]
                img.data[dst + 2] = buf[src + 2]
                img.data[dst + 3] = 255
            }
        }
        ctx.putImageData(img, 0, 0)
    }
}

// Usage — toggle with D key, update every 3rd frame
if (debugMode && frame % 3 === 0) {
    debug.show('heightmap',  rtA,              renderer)
    debug.show('mask-now',   maskCurrent,      renderer)
    debug.show('mask-prev',  maskPrevious,     renderer)
    debug.show('refraction', refractionTarget, renderer)
}
```

---

## File structure at end of episode 14

```
src/
  materials/
    PingPongFluidMaterial.ts   // episodes 4+
  mask/
    DepthMask.ts               // episodes 9+
  objects/
    FluidObject.ts             // episodes 12+
    ObjectPhysics.ts           // episodes 12+
  debug/
    DebugViewer.ts             // episodes 9+
  scene/
    Tray.ts                    // episode 1+
  ThreeScene.ts                // main scene
  main.ts
```

---

## What's NOT in episodes 1–14

- No Navier-Stokes (CPU or GPU) — that's episodes 15+
- No WASM — episode 15b
- No caustics on tray floor — episode 19
- No Fresnel / advanced lighting — episode 18
- No GLB models — episodes 9+ use primitives only
- No marching cubes — episode 6 (SPH)