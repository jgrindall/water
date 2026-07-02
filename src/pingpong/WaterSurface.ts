import * as THREE from 'three'
import { PingPongFluidMaterial } from './PingPongFluidMaterial'
import { getRenderTarget }       from './helpers'

const SIM_SIZE = 128

/**
 * The water plane: a PlaneGeometry driven by the GPU wave simulation.
 * Owns the PingPongFluidMaterial (sim + display shader), the refraction
 * render target, and the surface texture.
 */
export class WaterSurface {

    readonly mesh: THREE.Mesh
    private material:  PingPongFluidMaterial
    private refractionTarget: THREE.WebGLRenderTarget
    private mousePos = new THREE.Vector2()

    get waveRT():       THREE.WebGLRenderTarget { return this.material.currentSimRT }
    get refractionRT(): THREE.WebGLRenderTarget { return this.refractionTarget }

    constructor(renderer: THREE.WebGLRenderer) {
        this.material = new PingPongFluidMaterial(SIM_SIZE)
        this.material.init(renderer)

        const surface = new THREE.TextureLoader().load('/assets/foam.png')
        surface.wrapS = surface.wrapT = THREE.RepeatWrapping
        this.material.uniforms.uSurface.value = surface

        this.refractionTarget = getRenderTarget(window.innerWidth, window.innerHeight)
        this.material.uniforms.uRefraction.value = this.refractionTarget.texture
        const planeGeom = new THREE.PlaneGeometry(2, 2, SIM_SIZE, SIM_SIZE)

        this.mesh = new THREE.Mesh(planeGeom, this.material)
        this.mesh.rotation.x = -Math.PI / 2
    }

    public setFoamTextures(above: THREE.Texture, below: THREE.Texture): void {
        this.material.uniforms.uFoamAbove.value = above
        this.material.uniforms.uFoamBelow.value = below
    }

    public setMouse(ndcMouse: THREE.Vector2, raycaster: THREE.Raycaster, camera: THREE.Camera, down: number): void {
        raycaster.setFromCamera(ndcMouse, camera)
        const hits = raycaster.intersectObject(this.mesh)
        if (hits.length > 0 && hits[0].uv) {
            this.mousePos.copy(hits[0].uv)
        }
        this.material.setMouse(this.mousePos.x, this.mousePos.y, down)
    }

    private underwaterClip = [new THREE.Plane(new THREE.Vector3(0, -1, 0), 0)]

    public renderRefraction(scene: THREE.Scene, camera: THREE.Camera, renderer: THREE.WebGLRenderer): void {
        this.mesh.visible        = false
        renderer.clippingPlanes  = this.underwaterClip
        renderer.setRenderTarget(this.refractionTarget)
        renderer.render(scene, camera)
        renderer.clippingPlanes  = []
        this.mesh.visible        = true
    }

    public tick(renderer: THREE.WebGLRenderer, time: number): void {
        this.material.tick(renderer, time)
    }

    public onResize(): void {
        this.refractionTarget.setSize(window.innerWidth, window.innerHeight)
    }

    public dispose(): void {
        this.refractionTarget.dispose()
        this.material.dispose()
    }
}
