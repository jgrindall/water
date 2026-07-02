import * as THREE from 'three'
//@ts-ignore
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader'
import { FOAM_LAYER } from './FoamPass'
import type { PhysicsWorld } from './PhysicsWorld'

export class ObjectSpawner {
    private scene: THREE.Scene
    private suzanneRoot: THREE.Object3D | null = null
    private duckRoot:    THREE.Object3D | null = null

    constructor(scene: THREE.Scene) {
        this.scene = scene
        const loader = new GLTFLoader()
        loader.load('/assets/suzanne.glb', (gltf: any) => { this.suzanneRoot = gltf.scene })
        loader.load('/assets/duck.glb',    (gltf: any) => { this.duckRoot    = gltf.scene })
    }

    spawnInitial(isCone: boolean, color: number, position: THREE.Vector3): THREE.Mesh {
        const mesh = this.makePrimitive(isCone, color)
        mesh.position.copy(position)
        this.addPrimitive(mesh)
        return mesh
    }

    dropRandom(x: number, z: number, physics: PhysicsWorld): void {
        const pool: (() => void)[] = [
            () => {
                const mesh = this.makePrimitive(false, Math.random() * 0xffffff)
                mesh.position.set(x, 1.5, z)
                this.addPrimitive(mesh)
                physics.addSphere(mesh, 0.2)
            },
            () => {
                const mesh = this.makePrimitive(true, Math.random() * 0xffffff)
                mesh.position.set(x, 1.5, z)
                this.addPrimitive(mesh)
                physics.addCone(mesh, 0.25, 0.2)
            },
        ]
        if (this.suzanneRoot) pool.push(() => {
            const { obj, hull } = this.spawnGLB(this.suzanneRoot!, x, 1.5, z, 0.25)
            physics.addConvexHull(obj, hull)
        })
        if (this.duckRoot) pool.push(() => {
            const { obj, hull } = this.spawnGLB(this.duckRoot!, x, 1.5, z, 0.25)
            physics.addConvexHull(obj, hull)
        })
        pool[Math.floor(Math.random() * pool.length)]()
    }

    private spawnGLB(root: THREE.Object3D, x: number, y: number, z: number, scale: number): { obj: THREE.Object3D, hull: Float32Array } {
        const inner = root.clone(true)
        inner.traverse((child: any) => {
            if (child.isMesh) {
                child.material      = new THREE.MeshStandardMaterial({ color: Math.random() * 0xffffff })
                child.castShadow    = true
                child.receiveShadow = true
                child.layers.enable(FOAM_LAYER)
            }
        })
        inner.scale.setScalar(scale)
        inner.position.set(0, 0, 0)
        inner.updateMatrixWorld(true)

        // Centre on bounding box so the physics body origin matches the visual centre.
        const box = new THREE.Box3().setFromObject(inner)
        const centre = new THREE.Vector3()
        box.getCenter(centre)
        inner.position.sub(centre)
        inner.updateMatrixWorld(true)

        // Extract convex hull vertices in wrapper-local space (centred).
        const hull = this.collectVertices(inner)

        const wrapper = new THREE.Group()
        wrapper.position.set(x, y, z)
        wrapper.add(inner)
        wrapper.userData.isFloating = true
        this.scene.add(wrapper)
        return { obj: wrapper, hull }
    }

    private collectVertices(obj: THREE.Object3D): Float32Array {
        const verts: number[] = []
        const tmp = new THREE.Vector3()
        obj.traverse((child: any) => {
            if (!child.isMesh) return
            const pos = child.geometry.attributes.position as THREE.BufferAttribute
            for (let i = 0; i < pos.count; i++) {
                tmp.fromBufferAttribute(pos, i)
                tmp.applyMatrix4(child.matrixWorld)
                verts.push(tmp.x, tmp.y, tmp.z)
            }
        })
        return new Float32Array(verts)
    }

    private makePrimitive(isCone: boolean, color: number): THREE.Mesh {
        return new THREE.Mesh(
            isCone
                ? new THREE.ConeGeometry(0.2, 0.5, 32)
                : new THREE.SphereGeometry(0.2, 32, 32),
            new THREE.MeshStandardMaterial({ color })
        )
    }

    private addPrimitive(mesh: THREE.Mesh): void {
        mesh.castShadow    = true
        mesh.receiveShadow = true
        mesh.layers.enable(FOAM_LAYER)
        mesh.userData.isFloating = true
        this.scene.add(mesh)
    }
}
