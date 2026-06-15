/**
 * PingPongFluidMaterial
 *
 * A Three.js ShaderMaterial that runs a GPU wave simulation and renders the
 * resulting animated water surface. It owns everything needed for the sim:
 * three render targets, an internal scene, and an orthographic camera, so
 * the caller never has to touch any of that machinery.
 *
 * HOW PING-PONG BUFFERING WORKS
 *
 * The wave equation needs two frames of history: h(t-1) and h(t-2). We keep
 * three render targets (A, B, C) and rotate which one we write into each tick:
 *
 *   tick 0 : read A (cur) + B (prev) -> write C    rotate: A=C, B=A, C=B
 *   tick 1 : read C (cur) + A (prev) -> write B    ...
 *   tick 2 : read B (cur) + C (prev) -> write A    ...
 *
 * After the rotate, the buffer at index (_currentIndex+2)%3 is always the
 * most recently written frame, which we hand to the display shader.
 *
 * WHY THIS CLASS EXTENDS ShaderMaterial
 *
 * The water mesh takes this as its .material directly:
 *
 *   waterMesh.material = new PingPongFluidMaterial()
 *
 * The material IS the display shader, so extending ShaderMaterial is natural.
 * The sim passes are just per-frame prep work before Three.js renders the mesh.
 *
 * UV / WORLD COORDINATE MAPPING
 *
 * The water plane is PlaneGeometry(2,2) rotated -PI/2 around X so it lies flat.
 * After that rotation, world (x, 0, z) maps to sim UV as:
 *
 *   u =  x * 0.5 + 0.5
 *   v = -z * 0.5 + 0.5   (Z is negated because the rotation flips the V axis)
 *
 * This mapping is used in sampleHeight() and must match what the display vertex
 * shader uses when it samples the heightmap.
 */

import * as THREE from 'three'
import simVertexShader       from '../shaders/vertex.glsl'
import simFragmentShader     from '../shaders/fragment.glsl'
import displayVertexShader   from '../shaders/display.vert.glsl'
import displayFragmentShader from '../shaders/display.frag.glsl'
import { getBufferTexture }  from './helpers'

const MAX_SPLASHES = 4

type SimUniforms = {
    uCurrent: {
        value: THREE.Texture
    }
    uPrevious: { 
        value: THREE.Texture 
    }
    uMousePos: {
        value: THREE.Vector2 
    }
    uMouseDown: {
        value: number 
    }
    uResolution: { 
        value: THREE.Vector2
    }
    uTime: {
        value: number 
    }
    uObjSplashes: { 
        value: THREE.Vector3[]  // xy = UV pos, z = strength
    }
    uObjSplashCount: {
        value: number
    }
}

export class PingPongFluidMaterial extends THREE.ShaderMaterial {

    // The three rotating sim textures and the index we write into this tick.
    private _buffers: THREE.WebGLRenderTarget[]
    private _currentIndex = 0

    get currentSimRT(): THREE.WebGLRenderTarget {
        return this._buffers[(this._currentIndex + 2) % 3]
    }

    // A private fullscreen quad + ortho camera rendered into one of the
    // _buffers each frame. The caller never sees this scene.
    private _scene: THREE.Scene
    private _orthoCamera: THREE.OrthographicCamera
    private _uniforms: SimUniforms

    // addSplash() accumulates impulses here; tick() flushes them to the shader
    // and resets the count. One-frame delay is imperceptible.
    private _pendingCount = 0


    constructor(resolution = 128) {
        // super() sets up this instance as the DISPLAY material.
        // The sim runs in a completely separate internal scene below.
        super({
            vertexShader:   displayVertexShader,
            fragmentShader: displayFragmentShader,
            uniforms: {
                uTexture:           { value: null },  // updated every tick -> current sim frame
                uRefraction:        { value: null },  // set by ThreeScene after refraction pass
                uSurface:           { value: null },  // foam/surface texture, set by ThreeScene
                // Top-down render of objects: 1 where above water, 0 where below.
                // Edge detection in the display shader finds the waterline ring.
                // Works for any mesh shape — no CPU shape math needed.
                uFoamAbove:         { value: null },
                uFoamBelow:         { value: null },
                uResolution:        { value: new THREE.Vector2(resolution, resolution) },
                uDisplacementScale: { value: 0.35 },
                uTime:              { value: 0 },
            },
            transparent: true,
            depthWrite:  false,
        })

        // HalfFloat gives us sub-zero heights for free
        // (values stored as 0-1, where 0.5 = calm surface).
        this._buffers = [
            getBufferTexture(resolution, resolution),
            getBufferTexture(resolution, resolution),
            getBufferTexture(resolution, resolution),
        ]

        // Sim uniforms are separate from the display uniforms above.
        // They live on the internal sim ShaderMaterial, not on `this`.

        const splashes = Array.from({ length: MAX_SPLASHES }).map(() => new THREE.Vector3())

        this._uniforms = {
            uCurrent: {
                value: this._buffers[1].texture
            },
            uPrevious: {
                value: this._buffers[0].texture 
            },
            uMousePos: {
                value: new THREE.Vector2() 
            },
            uMouseDown: {
                value: 0
            },
            uResolution: {
                value: new THREE.Vector2(resolution, resolution) 
            },
            uTime: {
                value: 0 
            },
            uObjSplashes: {
                value: splashes
            },
            uObjSplashCount: {
                value: 0 
            },
        }

        // Fullscreen quad in clip space (-1..1). The ortho camera looks at it
        // straight-on, so the fragment shader runs once per sim texel.
        const simMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(2, 2),
            new THREE.ShaderMaterial({
                vertexShader:   simVertexShader,
                fragmentShader: simFragmentShader,
                uniforms:       this._uniforms,
            })
        )

        this._orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
        this._orthoCamera.position.z = 1
        this._scene = new THREE.Scene()
        this._scene.add(simMesh)
    }

    /**
     * Clear all three sim buffers to 0.5 (the neutral/calm water value).
     * Must be called once after construction, before the first tick().
     * Requires the renderer because GPU memory isn't zero-initialised by default.
     */
    public init(renderer: THREE.WebGLRenderer): void {
        renderer.setClearColor(0x808080, 1)
        for (const buf of this._buffers) {
            renderer.setRenderTarget(buf)
            renderer.clear()
        }
        renderer.setRenderTarget(null)
        renderer.setClearColor(0x000000, 0)
    }

    /**
     * Advance the simulation by one frame and update the display texture.
     * Call this every frame before the scene is rendered to the screen.
     */
    public tick(renderer: THREE.WebGLRenderer, time: number): void {
        // Point the sim shader at the two most-recently-written buffers as inputs.
        const curIdx  = (this._currentIndex + 2) % 3
        const prevIdx = (this._currentIndex + 1) % 3

        this._uniforms.uCurrent.value = this._buffers[curIdx].texture
        this._uniforms.uPrevious.value = this._buffers[prevIdx].texture
        this._uniforms.uTime.value = time
        this._uniforms.uObjSplashCount.value = this._pendingCount

        // Run the wave equation shader into the next write slot.
        renderer.setRenderTarget(this._buffers[this._currentIndex])
        renderer.render(this._scene, this._orthoCamera)
        renderer.setRenderTarget(null)

        // Flush the splash queue - impulses last exactly one frame.
        this._pendingCount = 0
        this._currentIndex = (this._currentIndex + 1) % 3

        // Hand the freshly-written frame to the display shader.
        this.uniforms.uTexture.value = this._buffers[(this._currentIndex + 2) % 3].texture
        this.uniforms.uTime.value = time
    }

    /**
     * Drive the interactive mouse splash.
     * u, v are UV coordinates on the water surface (0-1).
     * Pass down=0 to stop splashing on mouse up.
     */
    public setMouse(u: number, v: number, down: number): void {
        this._uniforms.uMousePos.value.set(u, v)
        this._uniforms.uMouseDown.value = down
    }

    /**
     * Queue a single-frame impulse at UV (u, v) with the given strength.
     * Queued splashes are flushed by the next tick() call.
     * Used for object-driven wakes and drops.
     */
    public addSplash(u: number, v: number, strength: number): void {
        if (this._pendingCount < MAX_SPLASHES) {
            this._uniforms.uObjSplashes.value[this._pendingCount].set(u, v, strength)
            this._pendingCount++
        }
    }

    public dispose(): void {
        for (const buf of this._buffers){
            buf.dispose()
        }
        super.dispose()
    }
}
