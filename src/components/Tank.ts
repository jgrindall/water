import * as THREE from 'three'
//@ts-ignore
import { GLTFLoader }     from 'three/examples/jsm/loaders/GLTFLoader'
//@ts-ignore
import { KTX2Loader }     from 'three/examples/jsm/loaders/KTX2Loader'
//@ts-ignore
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module'
import * as dat from 'dat.gui'
import { PhysicsWorld }  from './PhysicsWorld'

// Tweak until wireframes align with the visible GLB mesh.
const TANK = {
    outerHalf:  1.10,  // half outer width/depth (square tank assumed)
    innerHalf:  1.00,  // half inner cavity width/depth
    wallHalfH:  0.10,  // half height of the four walls
    wallY:      0.10,  // y centre of walls
    floorY:    -0.30,  // y centre of floor slab
    floorHalfH: 0.05,  // half thickness of floor
}

function bodies(): [number, number, number, number, number, number][] {
    const { outerHalf, innerHalf, wallHalfH, wallY, floorY, floorHalfH } = TANK
    const wh = (outerHalf - innerHalf) / 2
    const wc = innerHalf + wh
    return [
        [0,    floorY, 0,    outerHalf, floorHalfH, outerHalf], // floor
        [-wc,  wallY,  0,    wh, wallHalfH, outerHalf],          // left
        [ wc,  wallY,  0,    wh, wallHalfH, outerHalf],          // right
        [0,    wallY,  -wc,  innerHalf, wallHalfH, wh],          // back
        [0,    wallY,   wc,  innerHalf, wallHalfH, wh],          // front
    ]
}

export class Tank {
    constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, physics: PhysicsWorld, gui: dat.GUI) {
        this.loadGLB(scene, renderer)
        this.setupPhysics(physics)
        this.setupWireframes(scene, gui)
    }

    private loadGLB(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
        const ktx2 = new KTX2Loader().setTranscoderPath('/').detectSupport(renderer)
        new GLTFLoader()
            .setKTX2Loader(ktx2)
            .setMeshoptDecoder(MeshoptDecoder)
            .load('/assets/tank.glb', (gltf: any) => {
                gltf.scene.scale.set(1.1, 1.1, 1.1)
                gltf.scene.position.set(0, -0.1, 0)
                scene.add(gltf.scene)
            })
    }

    private setupPhysics(physics: PhysicsWorld): void {
        for (const [px, py, pz, hx, hy, hz] of bodies()) {
            physics.addStaticCuboid({ x: px, y: py, z: pz }, hx, hy, hz)
        }
    }

    private setupWireframes(scene: THREE.Scene, gui: dat.GUI): void {
        const mat  = new THREE.MeshBasicMaterial({ color: 0x00ff88, wireframe: true })
        const wfs  = bodies().map(([px, py, pz, hx, hy, hz]) => {
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), mat)
            mesh.position.set(px, py, pz)
            scene.add(mesh)
            return mesh
        })

        const state = { visible: true }
        gui.add(state, 'visible').name('Tank wireframes').onChange((v: boolean) => {
            wfs.forEach(m => { m.visible = v })
        })
    }
}
