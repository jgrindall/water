import * as THREE from 'three'
import { FluidSolver } from './FluidSolver'

export const FLUID_N = 128
const N = FLUID_N
const WORLD_HALF = 1.0
const DENSITY_CONTRAST = 12  // density hovers close to 0.5 — amplify around the midpoint so changes are visible

type Pair = { mesh: THREE.Object3D }

export class NavierStokesWater {
    private solver:   FluidSolver
    private geometry: THREE.PlaneGeometry
    private prevPos = new Map<THREE.Object3D, THREE.Vector3>()
    private logFrame = 0

    public readonly mesh: THREE.Mesh

    constructor() {
        this.solver = new FluidSolver({
            solverSize: N,
            timeStep: 0.1,
            iterations: 8,
            diffusionSpeed: 0,
            viscosity: 0.02,
            velocityDamping: 0.035,
            densityRecovery: 0.002,
            densityProvider: { getAt: () => 0.5 },
        })

        // N×N segments → (N+1)×(N+1) vertices, flat — density is shown via vertex color, not height
        this.geometry = new THREE.PlaneGeometry(WORLD_HALF * 2, WORLD_HALF * 2, N, N)
        const vertexCount = (N + 1) * (N + 1)
        this.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vertexCount * 3), 3))

        const mat = new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.55,
            metalness: 0.0,
            side: THREE.DoubleSide,
        })

        this.mesh = new THREE.Mesh(this.geometry, mat)
        // Rotate so the plane lies flat — local Z becomes world Y (height)
        this.mesh.rotation.x = -Math.PI / 2
        this.mesh.position.y = 0
    }

    // buffer: RGBA Uint8Array from readRenderTargetPixels (OpenGL origin = bottom-left)
    // w/h should equal N; pixel → grid mapping mirrors the vertex loop coordinate system
    // Objects carve a "hole" in the density field where they sit; densityRecovery pulls
    // it back to background once they move off. No velocity is touched here — an object's
    // own motion is what drives ripples, via the pairs loop in tick().
    applyFootprint(buffer: Uint8Array, w: number, h: number): void {
        for (let py = 0; py < h; py++) {
            for (let px = 0; px < w; px++) {
                if (buffer[(py * w + px) * 4 + 3] > 128) {
                    const gi = px + 1          // px=0 → world X=-1 → gi=1
                    const gj = py + 1          // py=0 (GL bottom/+Z) → gj=1, matching the tick() vertex-grid convention
                    this.solver.updateDensity(gi, gj, 0.15, true)
                }
            }
        }
    }

    // uvX/uvY: 0-1 from raycaster hit, du/dv: UV-space velocity
    paint(uvX: number, uvY: number, du: number, dv: number, radius = 2): void {
        const ix = Math.round(uvX * N)
        const iy = Math.round(uvY * N)
        console.log(`paint ix=${ix} iy=${iy} du=${du.toFixed(3)} dv=${dv.toFixed(3)}`)
        for (let di = -radius; di <= radius; di++) {
            for (let dj = -radius; dj <= radius; dj++) {
                if (di * di + dj * dj <= radius * radius) {
                    this.solver.updateVelocity(ix + di, iy + dj, du * 300, dv * 300)
                    this.solver.updateDensity(ix + di, iy + dj, 0.15, true)
                }
            }
        }
    }

    tick(pairs: Pair[]): void {
        for (const { mesh } of pairs) {
            const pos  = mesh.position
            const prev = this.prevPos.get(mesh) ?? pos.clone()
            const du = (pos.x - prev.x) * 80
            const dv = (pos.z - prev.z) * 80
            if (Math.abs(du) > 0.001 || Math.abs(dv) > 0.001) {
                const ix = Math.round(((pos.x / WORLD_HALF) * 0.5 + 0.5) * N)
                const iy = Math.round(((pos.z / WORLD_HALF) * 0.5 + 0.5) * N)
                for (let di = -2; di <= 2; di++)
                    for (let dj = -2; dj <= 2; dj++)
                        this.solver.updateVelocity(ix + di, iy + dj, du, dv)
            }
            this.prevPos.set(mesh, pos.clone())
        }

        this.solver.velocityStep()
        this.solver.densityStep()

        // Push density → vertex color (flat plane, no height displacement)
        const color = this.geometry.attributes.color as THREE.BufferAttribute
        let minD = 1, maxD = 0
        for (let row = 0; row <= N; row++) {
            for (let col = 0; col <= N; col++) {
                const gi = Math.min(N, Math.max(1, col + 1))
                const gj = Math.min(N, Math.max(1, N + 1 - row))  // UV.y=1 (top) → iy=N → gj=N
                const d  = this.solver.getDensityAt(gi, gj)
                minD = Math.min(minD, d)
                maxD = Math.max(maxD, d)
                const c = Math.min(1, Math.max(0, 0.5 + (d - 0.5) * DENSITY_CONTRAST))
                color.setXYZ(row * (N + 1) + col, c, c, c)
            }
        }
        color.needsUpdate = true

        if (this.logFrame++ % 60 === 0) {
            console.log(`density min=${minD.toFixed(3)} max=${maxD.toFixed(3)}`)
        }
    }
}
