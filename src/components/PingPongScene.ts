import * as THREE from 'three'
//@ts-ignore
import { OrbitControls }   from 'three/examples/jsm/controls/OrbitControls'
//@ts-ignore
import Stats               from 'three/examples/jsm/libs/stats.module'
import * as dat            from 'dat.gui'
import { watch }           from 'vue'
import { PhysicsWorld }    from './PhysicsWorld'
import { FoamPass } from './FoamPass'
import { WaterSurface }    from './WaterSurface'
import { Tank }            from './Tank'
import { DebugViewer }    from './DebugViewer'
import { ObjectSpawner }  from './ObjectSpawner'
import type { useUiStore } from '../stores/ui'

export class PingPongScene {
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
    private spawner:  ObjectSpawner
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
        dirLight.position.set(-6, 3, 5)
        dirLight.castShadow = true
        dirLight.shadow.camera.near = 0.5
        dirLight.shadow.camera.far  = 20
        dirLight.shadow.camera.left = dirLight.shadow.camera.bottom = -2
        dirLight.shadow.camera.right = dirLight.shadow.camera.top   =  2
        dirLight.shadow.mapSize.set(512, 512)
        dirLight.shadow.intensity = 0.3
        this.scene.add(dirLight)
        this.scene.add(new THREE.AmbientLight(0xffffff, 0.333))

        this.water = new WaterSurface(this.renderer)
        this.scene.add(this.water.mesh)

        this.foam = new FoamPass()
        this.water.setFoamTextures(this.foam.aboveTexture, this.foam.belowTexture)

        this.debug   = new DebugViewer()
        this.spawner = new ObjectSpawner(this.scene)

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
    }

    async initPhysics(): Promise<void> {
        this.physics = await PhysicsWorld.create()

        new Tank(this.scene, this.physics, this.gui)

        const [sphere, cone] = this.scene.children.filter(c => c.userData.isFloating) as THREE.Mesh[]
        if (sphere) this.physics.addSphere(sphere, 0.2)
        if (cone)   this.physics.addCone(cone, 0.25, 0.2)
    }

    private spawnInitialObjects(): void {
        this.spawner.spawnInitial(false, 0x990044, new THREE.Vector3(0, 1.0, 0))
        this.spawner.spawnInitial(true,  0x009900, new THREE.Vector3(0.5, 1.2, 0))
    }

    private dropObject(): void {
        if (!this.physics) return
        const x = (Math.random() - 0.5) * 0.8
        const z = (Math.random() - 0.5) * 0.8
        this.spawner.dropRandom(x, z, this.physics)
    }

    private animate(): void {
        this.stats.update()
        this.timer.update()
        const t = this.timer.getElapsed()

        this.physics?.step()
        this.orbit?.update()
        this.water.setMouse(this.ndcMouse, this.raycaster, this.camera, this.orbit?.enabled ? 0 : this.mouseDown)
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
