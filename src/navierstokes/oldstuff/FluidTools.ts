/**
 import { IFluidSolver } from "../types";

import { IFluidDrawingTool } from "../types";
import { RakeFluidDrawingTool } from "./RakeFluidDrawingTool";
import { FingerFluidDrawingTool } from "./FingerFluidDrawingTool";

import Salad from "@salad";

const mapToolToClass: {
    [tool in Salad.DrawingToolSetting["tool"]]: new (fluidSolver: IFluidSolver) => IFluidDrawingTool;
} = {
    rake: RakeFluidDrawingTool,
    chalk: FingerFluidDrawingTool,
    pen: FingerFluidDrawingTool,
    pencil: FingerFluidDrawingTool,
    eraser: FingerFluidDrawingTool,
    stick: FingerFluidDrawingTool,
    mouse: FingerFluidDrawingTool,
};

export const getTool = (
    fluidSolver: IFluidSolver,
    settings?: Salad.DrawingToolSetting,
): IFluidDrawingTool => {
    if (!settings) {
        return new FingerFluidDrawingTool(fluidSolver);
    } else {
        const Klass = mapToolToClass[settings.tool];
        return new Klass(fluidSolver);
    }
};
**/