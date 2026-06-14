import * as THREE from 'three'
//@ts-ignore
import { GLTFLoader }     from 'three/examples/jsm/loaders/GLTFLoader'
//@ts-ignore
import { KTX2Loader }     from 'three/examples/jsm/loaders/KTX2Loader'
//@ts-ignore
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module'
//@ts-ignore
import Stats              from 'three/examples/jsm/libs/stats.module'
import { PingPongFluidMaterial } from './PingPongFluidMaterial'
import { PhysicsWorld }          from './PhysicsWorld'

const SIM_SIZE = 128

export class ThreeScene {
    private mainScene:        THREE.Scene
    private mainCamera:       THREE.PerspectiveCamera
    private renderer:         THREE.WebGLRenderer
    private waterMesh:        THREE.Mesh
    private waterMaterial:    PingPongFluidMaterial
    private refractionTarget: THREE.WebGLRenderTarget
    private raycaster:        THREE.Raycaster
    private timer:            THREE.Timer
    private ndcMouse  = new THREE.Vector2()
    private mousePos  = new THREE.Vector2()
    private mouseDown = 0
    private stats: any
    private physics: PhysicsWorld | null = null

    // All meshes that sit on the water - used later for the foam depth pass
    floatingObjects: THREE.Mesh[] = []

    constructor(canvas: HTMLCanvasElement) {
        this.stats = new Stats()
        document.body.appendChild(this.stats.dom)

        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
        this.renderer.setClearColor(0x000000, 0)
        this.renderer.setSize(window.innerWidth, window.innerHeight)
        this.renderer.setAnimationLoop(this.animate.bind(this))

        this.mainScene  = new THREE.Scene()
        this.mainCamera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000)
        this.mainCamera.position.set(0, 1.25, 1.25)
        this.mainCamera.lookAt(0, 0, 0)

        // Water
        this.waterMaterial = new PingPongFluidMaterial(SIM_SIZE)
        this.waterMaterial.init(this.renderer)

        const surface = new THREE.TextureLoader().load('/assets/foam.png')
        surface.wrapS = surface.wrapT = THREE.RepeatWrapping
        this.waterMaterial.uniforms.uSurface.value = surface

        this.refractionTarget = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
        })
        this.waterMaterial.uniforms.uRefraction.value = this.refractionTarget.texture

        this.waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 128, 128), this.waterMaterial)
        this.waterMesh.rotation.x = -Math.PI / 2
        this.mainScene.add(this.waterMesh)

        // Lights
        const dirLight = new THREE.DirectionalLight(0xffffff, 2)
        dirLight.position.set(5, 5, 5)
        this.mainScene.add(dirLight)
        this.mainScene.add(new THREE.AmbientLight(0xffffff, 0.333))

        // Initial floating objects - registered with physics in initPhysics()
        const sphere = new THREE.Mesh(
            new THREE.SphereGeometry(0.2, 32, 32),
            new THREE.MeshStandardMaterial({ color: 0x990044 })
        )
        sphere.position.set(0, 1.0, 0)

        const cone = new THREE.Mesh(
            new THREE.ConeGeometry(0.2, 0.5, 32),
            new THREE.MeshStandardMaterial({ color: 0x009900 })
        )
        cone.position.set(0.5, 1.2, 0)

        this.floatingObjects = [sphere, cone]
        this.floatingObjects.forEach(m => this.mainScene.add(m))

        // Tank
        const ktx2 = new KTX2Loader().setTranscoderPath('/').detectSupport(this.renderer)
        new GLTFLoader()
            .setKTX2Loader(ktx2)
            .setMeshoptDecoder(MeshoptDecoder)
            .load('/assets/tank.glb', (gltf: any) => {
                gltf.scene.scale.set(1.1, 1.1, 1.1)
                gltf.scene.position.set(0, -0.1, 0)
                this.mainScene.add(gltf.scene)
            })

        this.raycaster = new THREE.Raycaster()
        this.timer     = new THREE.Timer()

        window.addEventListener('resize',    this.onWindowResize.bind(this))
        window.addEventListener('mousemove', (e) => {
            this.ndcMouse.x =  (e.clientX / window.innerWidth)  * 2 - 1
            this.ndcMouse.y = -(e.clientY / window.innerHeight) * 2 + 1
        })
        window.addEventListener('mousedown', () => { this.mouseDown = 1 })
        window.addEventListener('mouseup',   () => { this.mouseDown = 0 })
        window.addEventListener('click',     this.onCanvasClick.bind(this))
    }

    // Must be called once after construction - initialises the Rapier WASM module
    async initPhysics(): Promise<void> {
        this.physics = await PhysicsWorld.create()
        this.physics.addSphere(this.floatingObjects[0] as THREE.Mesh, 0.2)
        this.physics.addCone(this.floatingObjects[1] as THREE.Mesh, 0.25, 0.2)
    }

    // Click anywhere on the water to drop a new sphere from above that point
    private onCanvasClick(e: MouseEvent): void {
        if (!this.physics) return

        const ndc = new THREE.Vector2(
             (e.clientX / window.innerWidth)  * 2 - 1,
            -(e.clientY / window.innerHeight) * 2 + 1
        )
        this.raycaster.setFromCamera(ndc, this.mainCamera)
        const hits = this.raycaster.intersectObject(this.waterMesh)
        if (hits.length === 0) return

        const p = hits[0].point
        const mesh = new THREE.Mesh(
            new THREE.SphereGeometry(0.2, 32, 32),
            new THREE.MeshStandardMaterial({ color: Math.random() * 0xffffff })
        )
        mesh.position.set(p.x, 1.5, p.z)
        this.mainScene.add(mesh)
        this.floatingObjects.push(mesh)
        this.physics.addSphere(mesh, 0.2)
    }

    private animate(): void {
        this.stats.update()
        this.timer.update()
        const t = this.timer.getElapsed()

        this.physics?.step()

        // Mouse -> UV on water surface
        this.raycaster.setFromCamera(this.ndcMouse, this.mainCamera)
        const hits = this.raycaster.intersectObject(this.waterMesh)
        if (hits.length > 0 && hits[0].uv) this.mousePos.copy(hits[0].uv)
        this.waterMaterial.setMouse(this.mousePos.x, this.mousePos.y, this.mouseDown)

        this.waterMaterial.tick(this.renderer, t)

        // Refraction pass - scene without water
        this.waterMesh.visible = false
        this.renderer.setRenderTarget(this.refractionTarget)
        this.renderer.render(this.mainScene, this.mainCamera)
        this.waterMesh.visible = true

        // Final render
        this.renderer.setRenderTarget(null)
        this.renderer.render(this.mainScene, this.mainCamera)
    }

    private onWindowResize(): void {
        this.mainCamera.aspect = window.innerWidth / window.innerHeight
        this.mainCamera.updateProjectionMatrix()
        this.renderer.setSize(window.innerWidth, window.innerHeight)
        this.refractionTarget.setSize(window.innerWidth, window.innerHeight)
    }
}
