import * as THREE from 'three'
import { getRenderTarget } from './helpers'
import foamVert from '../shaders/foam.vert.glsl'
import foamFrag from '../shaders/foam.frag.glsl'

export const FOAM_LAYER = 1

/**
 * Top-down render pass that produces a two-channel straddle mask.
 * R accumulates above-water fragments, G accumulates below-water fragments.
 * A texel where both R > 0 and G > 0 means geometry crosses y=0 at that XZ position —
 * i.e. the waterline. Edge detection on that region in the display shader gives the foam ring.
 * Works for any mesh shape; just call mesh.layers.enable(FOAM_LAYER) to include it.
 */
export class FoamPass {
    private target:   THREE.WebGLRenderTarget
    private orthoCamera:   THREE.OrthographicCamera
    private foamShaderMaterial: THREE.ShaderMaterial

    get texture(): THREE.Texture {
        return this.target.texture
    }

    constructor() {
        this.target = getRenderTarget(256, 256)

        // Top-down ortho camera covering the 2x2 water plane.
        // up=(0,0,-1) aligns the texture v-axis with the water UV mapping.
        
        this.orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
        this.orthoCamera.position.set(0, 5, 0)
        this.orthoCamera.up.set(0, 0, -1)
        this.orthoCamera.lookAt(0, 0, 0)
        this.orthoCamera.layers.set(FOAM_LAYER)

        this.foamShaderMaterial = new THREE.ShaderMaterial({
            vertexShader: foamVert,
            fragmentShader: foamFrag,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthTest: false,
            depthWrite: false,
        })
    }

    render(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
        renderer.setRenderTarget(this.target)
        renderer.setClearColor(0x000000, 1)
        renderer.clear()
        scene.overrideMaterial = this.foamShaderMaterial
        renderer.render(scene, this.orthoCamera)
        scene.overrideMaterial = null
    }

    dispose(): void {
        this.target.dispose()
        this.foamShaderMaterial.dispose()
    }
}
