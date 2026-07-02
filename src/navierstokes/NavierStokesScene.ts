import * as THREE from 'three'
//@ts-ignore
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls'
//@ts-ignore
import Stats             from 'three/examples/jsm/libs/stats.module'
import { watch }         from 'vue'
import { PhysicsWorld }  from './PhysicsWorld'
import { Tank }          from './Tank'
import { ObjectSpawner } from './ObjectSpawner'
import { NavierStokesWater, FLUID_N } from './NavierStokesWater'
import type { useUiStore }   from './stores/ui'

export class NavierStokesScene {
    private renderer: THREE.WebGLRenderer
    private scene:    THREE.Scene
    private camera:   THREE.PerspectiveCamera
    private timer:    THREE.Timer
    private stats:    any
    private orbit:    InstanceType<typeof OrbitControls>

    private water:    NavierStokesWater
    private physics:  PhysicsWorld | null = null
    private spawner:  ObjectSpawner

    // Top-down ortho pass — renders only physics objects to get their fluid footprint
    private footprintScene  = new THREE.Scene()
    private footprintCamera: THREE.OrthographicCamera
    private footprintTarget: THREE.WebGLRenderTarget
    private footprintBuffer = new Uint8Array(FLUID_N * FLUID_N * 4)
    private footprintMeshes = new Map<THREE.Object3D, THREE.Object3D>()

    private raycaster = new THREE.Raycaster()
    private ndcMouse  = new THREE.Vector2()
    private prevUV:   THREE.Vector2 | null = null
    private painting  = false

    constructor(canvas: HTMLCanvasElement, ui: ReturnType<typeof useUiStore>) {
        this.stats = new Stats()
        document.body.appendChild(this.stats.dom)

        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
        this.renderer.setClearColor(0x111111, 1)
        this.renderer.setSize(window.innerWidth, window.innerHeight)
        this.renderer.setAnimationLoop(this.animate.bind(this))
        this.renderer.shadowMap.enabled = true

        this.scene  = new THREE.Scene()
        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 100)
        this.camera.position.set(0, 1.2, 1.25)
        this.camera.lookAt(0, 0, 0)

        this.orbit = new OrbitControls(this.camera, canvas)
        this.orbit.enabled = false
        watch(() => ui.orbitEnabled, (v) => { this.orbit.enabled = v })

        // Lower/more grazing angle than before (was y=3, quite overhead) — raking light
        // across the surface makes height-map bumps read as real 3D shape via shading,
        // instead of the flat "ink drawing" look a steep top-down light gives.
        const dirLight = new THREE.DirectionalLight(0xffffff, 2.5)
        dirLight.position.set(-3, 1.4, 2.5)
        dirLight.castShadow = true
        this.scene.add(dirLight)
        this.scene.add(new THREE.AmbientLight(0xffffff, 0.25))

        this.water = new NavierStokesWater()
        this.scene.add(this.water.mesh)
        this.spawner = new ObjectSpawner(this.scene)

        // Camera sits above the fluid surface, looks straight down
        // rotation.x = -PI/2: local -Z → world -Y (downward), local +Y → world -Z (up in image)
        // near/far are clipped to a thin slab around the waterline (world Y = 0) so only the
        // slice of an object actually near the surface registers a footprint — not its full
        // silhouette. Must be smaller than the spawned objects' own extent (~0.15 half-height)
        // to actually cut through them, not just loosely bound them — otherwise a cone still
        // renders its whole base circle because none of it gets clipped away.
        const CAMERA_Y = 10
        const WATERLINE_BAND = 0.05
        this.footprintCamera = new THREE.OrthographicCamera(
            -1, 1, 1, -1, CAMERA_Y - WATERLINE_BAND, CAMERA_Y + WATERLINE_BAND
        )
        this.footprintCamera.position.set(0, CAMERA_Y, 0)
        this.footprintCamera.rotation.x = -Math.PI / 2

        this.footprintTarget = new THREE.WebGLRenderTarget(FLUID_N, FLUID_N)

        watch(() => ui.dropRequest, () => this.dropObject())

        this.timer = new THREE.Timer()
        window.addEventListener('resize',    this.onResize.bind(this))
        window.addEventListener('mousedown', () => { this.painting = true })
        window.addEventListener('mouseup',   () => { this.painting = false; this.prevUV = null })
        window.addEventListener('mousemove', (e) => this.onMouseMove(e))
    }

    async initPhysics(): Promise<void> {
        this.physics = await PhysicsWorld.create()
        new Tank(this.scene, this.physics)
    }

    private onMouseMove(e: MouseEvent): void {
        this.ndcMouse.x =  (e.clientX / window.innerWidth)  * 2 - 1
        this.ndcMouse.y = -(e.clientY / window.innerHeight) * 2 + 1

        if (!this.painting || this.orbit.enabled) return

        this.raycaster.setFromCamera(this.ndcMouse, this.camera)
        const hits = this.raycaster.intersectObject(this.water.mesh)
        if (!hits.length || !hits[0].uv) return

        const uv = hits[0].uv
        const du = this.prevUV ? uv.x - this.prevUV.x : 0
        const dv = this.prevUV ? uv.y - this.prevUV.y : 0

        this.water.paint(uv.x, uv.y, du, dv)
        this.prevUV = uv.clone()
    }

    private dropObject(): void {
        if (!this.physics) return
        const x = (Math.random() - 0.5) * 1.2
        const z = (Math.random() - 0.5) * 1.2
        this.spawner.dropRandom(x, z, this.physics)
    }

    private syncFootprintMeshes(): void {
        if (!this.physics) return
        const flatMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
        for (const { mesh } of this.physics.meshBodyPairs) {
            if (!this.footprintMeshes.has(mesh)) {
                // Clone geometry only, swap to flat white so depth/colour don't matter
                const ghost = mesh.clone(true)
                ghost.traverse((child: any) => {
                    if (child.isMesh) child.material = flatMat
                })
                this.footprintScene.add(ghost)
                this.footprintMeshes.set(mesh, ghost)
            }
            // Sync transform every frame
            const ghost = this.footprintMeshes.get(mesh)!
            ghost.position.copy(mesh.position)
            ghost.quaternion.copy(mesh.quaternion)
        }
    }

    // Render physics objects top-down into footprintTarget, read the pixels back, and
    // feed them to the water solver. Clear alpha must be 0 here (unlike the opaque main
    // canvas) so empty cells read back as alpha=0 and only actual objects register as "present".
    private renderFootprint(): void {
        this.syncFootprintMeshes()
        this.renderer.setRenderTarget(this.footprintTarget)
        this.renderer.setClearAlpha(0)
        this.renderer.clear()
        this.renderer.render(this.footprintScene, this.footprintCamera)
        this.renderer.readRenderTargetPixels(
            this.footprintTarget, 0, 0, FLUID_N, FLUID_N, this.footprintBuffer
        )
        this.renderer.setRenderTarget(null)
        this.renderer.setClearAlpha(1)
        this.water.applyFootprint(this.footprintBuffer, FLUID_N, FLUID_N)
    }

    private animate(): void {
        this.stats.update()
        this.timer.update()
        this.physics?.step()

        this.renderFootprint()

        if (this.physics) this.water.tick(this.physics.meshBodyPairs)
        this.orbit.update()
        this.renderer.render(this.scene, this.camera)
    }

    private onResize(): void {
        this.camera.aspect = window.innerWidth / window.innerHeight
        this.camera.updateProjectionMatrix()
        this.renderer.setSize(window.innerWidth, window.innerHeight)
    }
}
