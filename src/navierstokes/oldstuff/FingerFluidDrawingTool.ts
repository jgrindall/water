/**
 import { AFluidDrawingTool } from "./AFluidDrawingTool";

export class FingerFluidDrawingTool extends AFluidDrawingTool {
    public updateVelocity(ix: number, iy: number, newVelocity: { x: number; y: number }): void {
        this.fluidSolver!.updateVelocity(ix, iy, newVelocity.x, newVelocity.y);
    }
    public updateDensity(ix: number, iy: number, val: number): void {
        this.fluidSolver!.updateDensity(ix, iy, val, true);
    }
}
**/