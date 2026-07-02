/**
 * 
 import { averageOfLastN } from "../../../utils/averageOfLastN";
import { AFluidDrawingTool } from "./AFluidDrawingTool";

export class RakeFluidDrawingTool extends AFluidDrawingTool {
    // must be odd
    private static numProngsOnRake = 5;

    private static offsetBetweenProngs = 10;

    private offset: { x: number; y: number } = {
        x: 10,
        y: 0,
    };

    private getAngle(pos: { x: number; y: number }): number {
        // remove wobbling by averaging the last 3 mouse positions
        const smoothing = 3;

        if (!this.lastMousePositions || this.lastMousePositions.length === 0) {
            return Math.PI / 4;
        } else {
            const averaged = averageOfLastN(this.lastMousePositions, smoothing);
            const dx = pos.x - averaged.x;
            const dy = pos.y - averaged.y;
            // it's dx, dy not dy/dx because i stores the row and j the column
            return Math.atan2(dx, dy);
        }
    }

    public override updateMousePos(pos: { x: number; y: number }): void {
        const angle = this.getAngle(pos);

        this.offset = {
            x: Math.round(Math.cos(angle) * RakeFluidDrawingTool.offsetBetweenProngs),
            y: Math.round(Math.sin(angle) * RakeFluidDrawingTool.offsetBetweenProngs),
        };

        super.updateMousePos(pos);
    }

    public updateVelocity(ix: number, iy: number, newVelocity: { x: number; y: number }): void {
        for (let i = 0; i < RakeFluidDrawingTool.numProngsOnRake; i++) {
            const index = i - Math.floor(RakeFluidDrawingTool.numProngsOnRake / 2);
            const updateX = ix + index * this.offset.x;
            const updateY = iy + index * this.offset.y;
            this.fluidSolver!.updateVelocity(updateX, updateY, newVelocity.x, newVelocity.y);
        }
    }
    public updateDensity(ix: number, iy: number, val: number): void {
        for (let i = 0; i < RakeFluidDrawingTool.numProngsOnRake; i++) {
            const index = i - Math.floor(RakeFluidDrawingTool.numProngsOnRake / 2);
            const updateX = ix + index * this.offset.x;
            const updateY = iy + index * this.offset.y;
            this.fluidSolver!.updateDensity(updateX, updateY, val, true);
        }
    }
}
**/