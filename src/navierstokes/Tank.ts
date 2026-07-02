import * as THREE from 'three'
//@ts-ignore
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader'
import { PhysicsWorld } from './PhysicsWorld'

const TANK = {
    outerHalf:  1.10,
    innerHalf:  0.95,
    wallHalfH:  0.06,
    wallY:      0.10,
    floorY:    -0.30,
    floorHalfH: 0.05,
}

function bodies(): [number, number, number, number, number, number][] {
    const { outerHalf, innerHalf, wallHalfH, wallY, floorY, floorHalfH } = TANK
    const wh = (outerHalf - innerHalf) / 2
    const wc = innerHalf + wh
    return [
        [0,    floorY, 0,    outerHalf, floorHalfH, outerHalf],
        [-wc,  wallY,  0,    wh, wallHalfH, outerHalf],
        [ wc,  wallY,  0,    wh, wallHalfH, outerHalf],
        [0,    wallY,  -wc,  innerHalf, wallHalfH, wh],
        [0,    wallY,   wc,  innerHalf, wallHalfH, wh],
    ]
}

export class Tank {
    constructor(scene: THREE.Scene, physics: PhysicsWorld) {
        this.loadMesh(scene)
        this.setupPhysics(physics)
    }

    private loadMesh(scene: THREE.Scene): void {
        const loader = new THREE.TextureLoader()
        const load   = (name: string) => {
            const t = loader.load(`/assets/${name}`)
            t.wrapS = t.wrapT = THREE.RepeatWrapping
            return t
        }

        const colorTex = load('Tiles_006_COLOR_512.jpg')
        colorTex.colorSpace = THREE.SRGBColorSpace

        const mat = new THREE.MeshStandardMaterial({
            map:         colorTex,
            displacementMap: load('Tiles_006_DISP_256.png'),
            displacementScale: 0.015,
            normalMap:   load('Tiles_006_NRM_256.png'),
            normalScale: new THREE.Vector2(2, 2),
            roughness:   1,
            metalness:   0,
            side:        THREE.DoubleSide,
        })


        new GLTFLoader().load('/assets/tank.glb', (gltf: any) => {
            gltf.scene.traverse((child: any) => {
                if (!child.isMesh){
                    return
                }
                child.material = mat
                child.receiveShadow = true
            })
            scene.add(gltf.scene)
        })
    }

    private setupPhysics(physics: PhysicsWorld): void {
        for (const [px, py, pz, hx, hy, hz] of bodies()) {
            physics.addStaticCuboid({ x: px, y: py, z: pz }, hx, hy, hz)
        }
    }

}
