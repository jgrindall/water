import RAPIER from '@dimforge/rapier3d-compat'
import * as THREE from 'three'

type MeshBodyPair = {
    mesh: THREE.Object3D,
    body: RAPIER.RigidBody
}

export class PhysicsWorld {

    private world: RAPIER.World
    private _meshBodyPairs: MeshBodyPair[] = []

    static async create(): Promise<PhysicsWorld> {
        await RAPIER.init()
        return new PhysicsWorld()
    }

    private constructor() {
        const GRAVITY = 8;
        this.world = new RAPIER.World({
            x: 0,
            y: -GRAVITY,
            z: 0
        })
    }

    /**
     * Add a static cuboid to the physics world.
     * Used for the tank walls and floor.
     */
    public addStaticCuboid(position: THREE.Vector3Like, hx: number, hy: number, hz: number): void {
        const rigidBodyDesc = RAPIER.RigidBodyDesc.fixed();
        rigidBodyDesc.setTranslation(position.x, position.y, position.z);

        const rigidBody = this.world.createRigidBody(rigidBodyDesc)
        const colliderDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        this.world.createCollider(colliderDesc, rigidBody)
    }

    private makeBody(mesh: THREE.Object3D): RAPIER.RigidBody {
        const position = mesh.position;

        const rigidBodyDesc = RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(position.x, position.y, position.z);
        return this.world.createRigidBody(rigidBodyDesc);
    }

    public addSphere(mesh: THREE.Object3D, radius: number): void {
        const body = this.makeBody(mesh)
        const colliderDesc = RAPIER.ColliderDesc.ball(radius)
            .setRestitution(0.1)
            .setFriction(0.6);

        this.world.createCollider(colliderDesc, body)
        this._meshBodyPairs.push({
            body, 
            mesh
        })
    }

    public addConvexHull(mesh: THREE.Object3D, points: Float32Array): void {
        const body = this.makeBody(mesh)
        const desc = RAPIER.ColliderDesc.convexHull(points)
            ?? RAPIER.ColliderDesc.ball(0.2)  // fallback if hull computation fails
        desc.setRestitution(0.1).setFriction(0.6)
        this.world.createCollider(desc, body)
        this._meshBodyPairs.push({ body, mesh })
    }

    public addCone(mesh: THREE.Object3D, halfHeight: number, radius: number): void {
        const body = this.makeBody(mesh)
        const colliderDesc = RAPIER.ColliderDesc.cone(halfHeight, radius)
            .setRestitution(0.0)
            .setFriction(0.8);

        this.world.createCollider(colliderDesc, body);

        this._meshBodyPairs.push({
            body,
            mesh
        })
    }

    public get meshBodyPairs(): MeshBodyPair[] {
        return this._meshBodyPairs
    }

    public step(): void {
        this.world.step()
        for (const meshBodyPair of this._meshBodyPairs) {
            // sync them
            const position = meshBodyPair.body.translation()
            const rotation = meshBodyPair.body.rotation()

            meshBodyPair.mesh.position.set(position.x, position.y, position.z)
            meshBodyPair.mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w)
        }
    }
}
