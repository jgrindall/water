/**
import { IFluidSolver } from "../types";
import { IFluidDrawingTool } from "../types";

export abstract class AFluidDrawingTool implements IFluidDrawingTool {
    protected lastMousePositions: { x: number; y: number }[] | undefined = undefined;

    constructor(protected fluidSolver: IFluidSolver) {}
    public abstract updateVelocity(
        ix: number,
        iy: number,
        newVelocity: { x: number; y: number },
    ): void;
    public abstract updateDensity(ix: number, iy: number, val: number): void;

    public updateMousePos(pos: { x: number; y: number }): void {
        this.lastMousePositions!.push(pos);
    }

    public start(): void {
        this.lastMousePositions = [];
    }
}
**/
