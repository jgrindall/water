import * as THREE from 'three'
import { getRenderTarget } from './helpers'
import foamVert  from '../shaders/foam.vert.glsl'
import aboveFrag from '../shaders/foam_above.frag.glsl'
import belowFrag from '../shaders/foam_below.frag.glsl'

export const FOAM_LAYER = 1

const MAT = (frag: string) => new THREE.ShaderMaterial({
    vertexShader:   foamVert,
    fragmentShader: frag,
    side:       THREE.DoubleSide
})

export class FoamPass {
    private aboveTarget: THREE.WebGLRenderTarget
    private belowTarget: THREE.WebGLRenderTarget
    private camera:      THREE.OrthographicCamera
    private aboveMat:    THREE.ShaderMaterial
    private belowMat:    THREE.ShaderMaterial

    get aboveTexture(): THREE.Texture          { return this.aboveTarget.texture }
    get belowTexture(): THREE.Texture          { return this.belowTarget.texture }
    get aboveRT(): THREE.WebGLRenderTarget     { return this.aboveTarget }
    get belowRT(): THREE.WebGLRenderTarget     { return this.belowTarget }

    constructor() {
        this.aboveTarget = getRenderTarget(512, 512)
        this.belowTarget = getRenderTarget(512, 512)

        this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
        this.camera.position.set(0, 5, 0)
        this.camera.up.set(0, 0, -1)
        this.camera.lookAt(0, 0, 0)
        this.camera.layers.set(FOAM_LAYER)

        this.aboveMat = MAT(aboveFrag)
        this.belowMat = MAT(belowFrag)
    }

    private pass(scene: THREE.Scene, renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, mat: THREE.ShaderMaterial): void {
        renderer.setRenderTarget(target)
        renderer.setClearColor(0x000000, 1)
        renderer.clear()
        scene.overrideMaterial = mat
        renderer.render(scene, this.camera)
        scene.overrideMaterial = null
    }

    render(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
        this.pass(scene, renderer, this.aboveTarget, this.aboveMat)
        this.pass(scene, renderer, this.belowTarget, this.belowMat)
    }

    dispose(): void {
        this.aboveTarget.dispose()
        this.belowTarget.dispose()
        this.aboveMat.dispose()
        this.belowMat.dispose()
    }
}
