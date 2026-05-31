

import * as THREE from 'three'
//import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import vertexShader from "../shaders/vertex.glsl"
import fragmentShader from "../shaders/fragment.glsl"
import displayVertexShader from "../shaders/display.vert.glsl"
import displayFragmentShader from "../shaders/display.frag.glsl"
//@ts-ignore
import { DragControls } from 'three/examples/jsm/controls/DragControls'
import {DebugViewer} from "./DebugViewer"
//import {throttle} from 'lodash'

//@ts-ignore
import Stats from 'three/examples/jsm/libs/stats.module'

const SIM_SIZE = 128;

const getBufferTexture = (width: number, height: number) => {
    return new THREE.WebGLRenderTarget(width, height, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.HalfFloatType
    });
}

type Uniforms = {
    uCurrent:    {
        value: THREE.Texture 
    },
    uPrevious:   { value: THREE.Texture },
    uMousePos:   { value: THREE.Vector2 },
    uMouseDown:  { value: number },
    uResolution: { value: THREE.Vector2 },
    uTime:       { value: number }
}

type DisplayUniforms = {
    uTexture:           { value: THREE.Texture },
    uResolution:        { value: THREE.Vector2 },
    uDisplacementScale: { value: number },
    uTime:              { value: number }
}

export class ThreeScene {
    private mainScene: THREE.Scene
    private mainCamera: THREE.PerspectiveCamera

    private orthoCamera: THREE.OrthographicCamera
    private orthoScene: THREE.Scene

    private renderer: THREE.WebGLRenderer
    //private controls: OrbitControls
    private plane: THREE.Mesh
    private displayMesh: THREE.Mesh
    private displayMaterial: THREE.ShaderMaterial
    private raycaster: THREE.Raycaster
    private ndcMouse: THREE.Vector2
    private timer: THREE.Timer
    private canvas: HTMLCanvasElement;
    private buffers: THREE.WebGLRenderTarget[]
    private writeIdx: number = 0
    private debugViewer: DebugViewer = new DebugViewer()
    private stats: Stats = Stats()
    private mesh: THREE.Mesh


    private mouse: {
        pos: THREE.Vector2,
        down: number // actually 0/1
    } = {
        pos: new THREE.Vector2(0, 0),
        down: 0
    }
    private uniforms: Uniforms
    private displayUniforms: DisplayUniforms;

    constructor(canvas: HTMLCanvasElement) {

        document.body.appendChild(this.stats.dom)

        this.canvas = canvas;

        this.buffers = [
            getBufferTexture(SIM_SIZE, SIM_SIZE),
            getBufferTexture(SIM_SIZE, SIM_SIZE),
            getBufferTexture(SIM_SIZE, SIM_SIZE),
        ];

        this.mainScene = new THREE.Scene()

        this.mainCamera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000)
        this.mainCamera.position.z = 2

        this.orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
        this.orthoCamera.position.z = 1

        this.orthoScene = new THREE.Scene()

        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
            alpha: true
        })
        this.renderer.setClearColor(0x000000, 0)

        this.renderer.setSize(window.innerWidth, window.innerHeight)

        //const animateThrottled = throttle(this.animate.bind(this), 500)
        const animateThrottled = this.animate.bind(this);

        this.renderer.setAnimationLoop(animateThrottled)

        //this.controls = new OrbitControls(this.camera, this.renderer.domElement)

        const geometry = new THREE.PlaneGeometry(2, 2);

        this.uniforms = {
            uCurrent:    { value: this.buffers[1].texture },
            uPrevious:   { value: this.buffers[0].texture },
            uMousePos:   { value: this.mouse.pos },
            uMouseDown:  { value: this.mouse.down },
            uResolution: { value: new THREE.Vector2(SIM_SIZE, SIM_SIZE) },
            uTime:       { value: 0 }
        }

        // Initialise all three buffers to neutral water (0.5 = no displacement).
        const savedColor = new THREE.Color()
        this.renderer.getClearColor(savedColor)
        const savedAlpha = this.renderer.getClearAlpha()
        this.renderer.setClearColor(new THREE.Color(0.5, 0.5, 0.5), 1.0)
        for (const buf of this.buffers) {
            this.renderer.setRenderTarget(buf)
            this.renderer.clear()
        }
        this.renderer.setRenderTarget(null)
        this.renderer.setClearColor(savedColor, savedAlpha)

        this.displayUniforms = {
            uTexture:           {
                value: this.buffers[2].texture 
            },
            uResolution:        {
                value: new THREE.Vector2(SIM_SIZE, SIM_SIZE)
            },
            uDisplacementScale: { 
                value: 0.35 
            },
            uTime:              {
                value: 0 
            }
        }

        const shaderMaterial = new THREE.ShaderMaterial({
            vertexShader: vertexShader,
            fragmentShader: fragmentShader,
            uniforms: this.uniforms
        });

        this.plane = new THREE.Mesh(geometry, shaderMaterial)
        this.orthoScene.add(this.plane)

        const displayGeo = new THREE.PlaneGeometry(2, 2, 128, 128)
        
        this.displayMaterial = new THREE.ShaderMaterial({
            vertexShader: displayVertexShader,
            fragmentShader: displayFragmentShader,
            uniforms: this.displayUniforms
        })
        this.displayMesh = new THREE.Mesh(displayGeo, this.displayMaterial)
        this.displayMesh.rotation.x = -Math.PI / 6
        this.mainScene.add(this.displayMesh)

        this.raycaster = new THREE.Raycaster()
        this.ndcMouse = new THREE.Vector2()

        const light = new THREE.DirectionalLight(0xffffff, 2)
        light.position.set(5, 5, 5)
        this.mainScene.add(light)

        const light2 = new THREE.AmbientLight(0xffffff, 0.333)
        this.mainScene.add(light2)

        this.timer = new THREE.Timer()

        this.mesh = new THREE.Mesh(
            new THREE.SphereGeometry(0.1, 32, 32),
            new THREE.MeshStandardMaterial({
                color: 0x339900
            })
        )
        this.mesh.position.set(0, 1, 0)
        this.mainScene.add(this.mesh)

        const controls = new DragControls([this.mesh], this.mainCamera, this.renderer.domElement)

        this.addListeners()
    }

    private addListeners() : void{
        window.addEventListener('resize', this.onWindowResize.bind(this), false)

        window.addEventListener('mousemove', (event) => {
            this.ndcMouse.x = (event.clientX / window.innerWidth) * 2 - 1
            this.ndcMouse.y = -(event.clientY / window.innerHeight) * 2 + 1
        })

        window.addEventListener('mousedown', () => {
            this.mouse.down = 1;
        })
        window.addEventListener('mouseup',   () => {
            this.mouse.down = 0;
        })
    }

    private animate() : void{

        this.stats.update()

        // Three-buffer rotation: writeIdx is the target, the two slots behind it are history
        const curIdx  = (this.writeIdx + 2) % 3  // h(t-1) — most recent output
        const prevIdx = (this.writeIdx + 1) % 3  // h(t-2) — frame before that

        this.timer.update()

        // Raycast against the tilted display mesh to get UV at mouse hit
        this.raycaster.setFromCamera(this.ndcMouse, this.mainCamera)
        const hits = this.raycaster.intersectObject(this.displayMesh)
        if (hits.length > 0 && hits[0].uv) {
            this.mouse.pos.copy(hits[0].uv)
        }

        this.uniforms.uCurrent.value   = this.buffers[curIdx].texture
        this.uniforms.uPrevious.value  = this.buffers[prevIdx].texture
        this.uniforms.uMousePos.value  = this.mouse.pos
        this.uniforms.uMouseDown.value = this.mouse.down
        this.uniforms.uTime.value      = this.timer.getElapsed()

        // Simulation pass: read cur + prev, write new frame to writeIdx
        this.renderer.setRenderTarget(this.buffers[this.writeIdx])
        this.renderer.render(this.orthoScene, this.orthoCamera)

        // Display pass: show the freshly written frame
        this.displayUniforms.uTexture.value = this.buffers[this.writeIdx].texture
        this.displayUniforms.uTime.value    = this.timer.getElapsed()
        this.renderer.setRenderTarget(null)
        this.renderer.render(this.mainScene, this.mainCamera)

        this.writeIdx = (this.writeIdx + 1) % 3

        //this.debugViewer.add("bufferTexture1", this.bufferTexture1, this.renderer)
        //this.debugViewer.add("bufferTexture2", this.bufferTexture2, this.renderer)
    }

    onWindowResize() {
        this.mainCamera.aspect = window.innerWidth / window.innerHeight
        this.mainCamera.updateProjectionMatrix()
        this.renderer.setSize(window.innerWidth, window.innerHeight)
    }
}

