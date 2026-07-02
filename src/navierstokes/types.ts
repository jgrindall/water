export interface IDensityProvider {
    getAt(ix: number, iy: number): number
}

export interface FluidSolverOptions {
    solverSize: number
    timeStep: number
    iterations: number
    densityProvider: IDensityProvider
    diffusionSpeed: number
    viscosity?: number
    velocityDamping?: number   // fraction of velocity lost each step (0 = no damping, 0.5 = half lost)
    densityRecovery?: number   // rate density drifts back to neutral per step (0.002 = very slow)
}
