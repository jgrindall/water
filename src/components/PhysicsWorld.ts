import RAPIER from '@dimforge/rapier3d-compat'
import * as THREE from 'three'

type TrackedBody = {
    body: RAPIER.RigidBody
    mesh: THREE.Mesh
}

export class PhysicsWorld {
    private world: RAPIER.World
    private tracked: TrackedBody[] = []

    static async create(): Promise<PhysicsWorld> {
        await RAPIER.init()
        return new PhysicsWorld()
    }

    private constructor() {
        this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })

        // Static ground at y = 0 (water surface). Top face lands exactly at y = 0.
        const ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.05, 0))
        this.world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.05, 10), ground)
    }

    addSphere(mesh: THREE.Mesh, radius: number): void {
        const p = mesh.position
        const body = this.world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z)
        )
        this.world.createCollider(
            RAPIER.ColliderDesc.ball(radius).setRestitution(0.2).setFriction(0.8),
            body
        )
        this.tracked.push({ body, mesh })
    }

    addCone(mesh: THREE.Mesh, halfHeight: number, radius: number): void {
        const p = mesh.position
        const body = this.world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z)
        )
        this.world.createCollider(
            RAPIER.ColliderDesc.cone(halfHeight, radius).setRestitution(0.1).setFriction(0.9),
            body
        )
        this.tracked.push({ body, mesh })
    }

    // Returns the list of tracked bodies for external use (e.g. splash detection)
    get bodies(): TrackedBody[] {
        return this.tracked
    }

    step(): void {
        this.world.step()
        for (const { body, mesh } of this.tracked) {
            const t = body.translation()
            const r = body.rotation()
            mesh.position.set(t.x, t.y, t.z)
            mesh.quaternion.set(r.x, r.y, r.z, r.w)
        }
    }
}
