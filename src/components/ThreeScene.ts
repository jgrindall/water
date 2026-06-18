import * as THREE from 'three'
//@ts-ignore
import { OrbitControls }   from 'three/examples/jsm/controls/OrbitControls'
//@ts-ignore
import Stats               from 'three/examples/jsm/libs/stats.module'
import * as dat            from 'dat.gui'
import { watch }           from 'vue'
import { PhysicsWorld }    from './PhysicsWorld'
import { FoamPass, FOAM_LAYER } from './FoamPass'
import { WaterSurface }    from './WaterSurface'
import { Tank }            from './Tank'
import { DebugViewer }    from './DebugViewer'
import type { useUiStore } from '../stores/ui'

export class ThreeScene {
    private renderer:  THREE.WebGLRenderer
    private scene:     THREE.Scene
    private camera:    THREE.PerspectiveCamera
    private raycaster: THREE.Raycaster
    private timer:     THREE.Timer
    private stats:     any
    private gui:       dat.GUI

    private water:    WaterSurface
    private foam:     FoamPass
    private debug:    DebugViewer
    private physics:  PhysicsWorld | null = null
    private orbit:    InstanceType<typeof OrbitControls> | null = null

    private ndcMouse  = new THREE.Vector2()
    private mouseDown = 0

    constructor(canvas: HTMLCanvasElement, ui: ReturnType<typeof useUiStore>) {
        this.stats = new Stats()
        document.body.appendChild(this.stats.dom)

        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
        this.renderer.setClearColor(0x000000, 0)
        this.renderer.setSize(window.innerWidth, window.innerHeight)
        this.renderer.setAnimationLoop(this.animate.bind(this))
        this.renderer.shadowMap.enabled = true
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap

        this.scene  = new THREE.Scene()
        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000)
        this.camera.position.set(0, 1.2, 1.25)
        this.camera.lookAt(0, 0, 0)

        this.orbit = new OrbitControls(this.camera, canvas)
        this.orbit.enabled = false
        watch(() => ui.orbitEnabled, (v) => { this.orbit!.enabled = v })
        watch(() => ui.dropRequest,  () => { this.dropObject() })

        this.gui = new dat.GUI()
        const cam = this.gui.addFolder('Camera')
        cam.add(this.camera.position, 'x', -5, 5, 0.01).onChange(() => this.camera.lookAt(0, 0, 0))
        cam.add(this.camera.position, 'y', -5, 5, 0.01).onChange(() => this.camera.lookAt(0, 0, 0))
        cam.add(this.camera.position, 'z', -5, 5, 0.01).onChange(() => this.camera.lookAt(0, 0, 0))
        cam.open()

        const dirLight = new THREE.DirectionalLight(0xffffff, 2.5)
        dirLight.position.set(2, 3, 5)
        dirLight.castShadow = true
        dirLight.shadow.camera.near = 0.5
        dirLight.shadow.camera.far  = 20
        dirLight.shadow.camera.left = dirLight.shadow.camera.bottom = -2
        dirLight.shadow.camera.right = dirLight.shadow.camera.top   =  2
        dirLight.shadow.mapSize.set(1024, 1024)
        dirLight.shadow.intensity = 0.3
        this.scene.add(dirLight)
        this.scene.add(new THREE.AmbientLight(0xffffff, 0.333))

        this.water = new WaterSurface(this.renderer)
        this.scene.add(this.water.mesh)

        this.foam = new FoamPass()
        this.water.setFoamTextures(this.foam.aboveTexture, this.foam.belowTexture)

        this.debug = new DebugViewer()

        this.spawnInitialObjects()

        this.raycaster = new THREE.Raycaster()
        this.timer     = new THREE.Timer()

        window.addEventListener('resize',    this.onResize.bind(this))
        window.addEventListener('mousemove', (e) => {
            this.ndcMouse.x =  (e.clientX / window.innerWidth)  * 2 - 1
            this.ndcMouse.y = -(e.clientY / window.innerHeight) * 2 + 1
        })
        window.addEventListener('mousedown', () => { this.mouseDown = 1 })
        window.addEventListener('mouseup',   () => { this.mouseDown = 0 })
        window.addEventListener('click',     this.onCanvasClick.bind(this))
    }

    async initPhysics(): Promise<void> {
        this.physics = await PhysicsWorld.create()

        new Tank(this.scene, this.physics, this.gui)

        const [sphere, cone] = this.scene.children.filter(c => c.userData.isFloating) as THREE.Mesh[]
        if (sphere) this.physics.addSphere(sphere, 0.2)
        if (cone)   this.physics.addCone(cone, 0.25, 0.2)
    }

    private spawnInitialObjects(): void {
        const sphere = this.makeMesh(false, 0x990044)
        sphere.position.set(0, 1.0, 0)
        this.addToScene(sphere)

        const cone = this.makeMesh(true, 0x009900)
        cone.position.set(0.5, 1.2, 0)
        this.addToScene(cone)
    }

    private dropObject(): void {
        if (!this.physics) return
        const isCone = Math.random() < 0.5
        const mesh   = this.makeMesh(isCone, Math.random() * 0xffffff)
        mesh.position.set((Math.random() - 0.5) * 0.8, 1.5, (Math.random() - 0.5) * 0.8)
        this.addToScene(mesh)
        if (isCone) this.physics.addCone(mesh, 0.25, 0.2)
        else        this.physics.addSphere(mesh, 0.2)
    }

    private makeMesh(isCone: boolean, color: number): THREE.Mesh {
        const mesh = new THREE.Mesh(
            isCone
                ? new THREE.ConeGeometry(0.2, 0.5, 32)
                : new THREE.SphereGeometry(0.2, 32, 32),
            new THREE.MeshStandardMaterial({ color })
        )
        mesh.castShadow    = true
        mesh.receiveShadow = true
        return mesh
    }

    private addToScene(mesh: THREE.Mesh): void {
        mesh.layers.enable(FOAM_LAYER)
        mesh.userData.isFloating = true
        this.scene.add(mesh)
    }

    private onCanvasClick(e: MouseEvent): void {
        if (!this.physics) return
        const ndc = new THREE.Vector2(
             (e.clientX / window.innerWidth)  * 2 - 1,
            -(e.clientY / window.innerHeight) * 2 + 1
        )
        this.raycaster.setFromCamera(ndc, this.camera)
        const hits = this.raycaster.intersectObject(this.water.mesh)
        if (hits.length === 0) return

        const isCone = Math.random() < 0.5
        const mesh   = this.makeMesh(isCone, Math.random() * 0xffffff)
        mesh.position.set(hits[0].point.x, 1.5, hits[0].point.z)
        this.addToScene(mesh)
        if (isCone) this.physics.addCone(mesh, 0.25, 0.2)
        else        this.physics.addSphere(mesh, 0.2)
    }

    private animate(): void {
        this.stats.update()
        this.timer.update()
        const t = this.timer.getElapsed()

        this.physics?.step()
        this.orbit?.update()
        this.water.setMouse(this.ndcMouse, this.raycaster, this.camera, this.mouseDown)
        this.water.tick(this.renderer, t)
        this.foam.render(this.scene, this.renderer)
        this.water.renderRefraction(this.scene, this.camera, this.renderer)
        this.debug.add('above',      this.foam.aboveRT,       this.renderer)
        this.debug.add('below',      this.foam.belowRT,       this.renderer)
        this.debug.add('wave',       this.water.waveRT,       this.renderer)
        this.debug.add('refraction', this.water.refractionRT, this.renderer)

        this.renderer.setRenderTarget(null)
        this.renderer.render(this.scene, this.camera)
    }

    private onResize(): void {
        this.camera.aspect = window.innerWidth / window.innerHeight
        this.camera.updateProjectionMatrix()
        this.renderer.setSize(window.innerWidth, window.innerHeight)
        this.water.onResize()
    }
}
