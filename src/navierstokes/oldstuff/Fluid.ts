/**
import * as THREE from "three";
import { FluidSolver } from "./FluidSolver";
import { FluidOptions, IFluidSolver, IFluid, IFluidDrawingTool } from "./types";
import { IIntersectionHelper, getIntersectionHelper } from "../intersection/IntersectionHelper";

import { getTool } from "./tools/FluidTools";
import { IMaterialSoundHelper } from "../sound/types";
import { getSoundHelperForMaterialAndTool } from "../sound/MaterialSounds";
import { MaterialDrawer } from "../../components/materials/decorators/MaterialDrawer";
import { getImage } from "../utils/utils";

import Salad from "@salad";

const clrCanvas = (canvas: HTMLCanvasElement) =>
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);

const DEBUG = false;

export class Fluid implements IFluid {
    private renderer: THREE.WebGLRenderer | undefined;
    private camera: THREE.PerspectiveCamera | undefined;
    private scene: THREE.Scene | undefined;
    private fdBuffer: ImageData | undefined;
    private group: THREE.Group | undefined;
    private fluidSolver: IFluidSolver | undefined;
    private isMouseDown: boolean = false;
    private oldI: number | undefined = undefined;
    private oldJ: number | undefined = undefined;
    private bumpTexture: THREE.CanvasTexture | undefined;
    private alphaTexture: THREE.CanvasTexture | undefined;
    private drawingCanvas: HTMLCanvasElement | undefined;
    private contentsCanvas: HTMLCanvasElement | undefined;
    private alphaCanvas: HTMLCanvasElement | undefined;
    private meshAbove: THREE.Mesh;
    private meshBelow: THREE.Mesh;
    private intersectionHelper: IIntersectionHelper | undefined = undefined;
    private tool: IFluidDrawingTool | undefined = undefined;
    private sounds: IMaterialSoundHelper | undefined = undefined;
    private prevPoint: { x: number; y: number };

    constructor(private readonly options: FluidOptions, private readonly assetManager: Salad.IAssetManager) {
        this.drawingCanvas = document.createElement("canvas");
        this.alphaCanvas = document.createElement("canvas");
        this.contentsCanvas = document.createElement("canvas");

        this.drawingCanvas!.width = this.options.solver.size;
        this.drawingCanvas!.height = this.options.solver.size;
        this.alphaCanvas!.width = this.options.solver.size;
        this.alphaCanvas!.height = this.options.solver.size;
        this.contentsCanvas!.width = this.options.solver.size;
        this.contentsCanvas!.height = this.options.solver.size;

        this.update = this.update.bind(this);

        const drawingContext = this.drawingCanvas!.getContext("2d");
        //@ts-ignore
        drawingContext.willReadFrequently = true;

        const contentsContext = this.contentsCanvas!.getContext("2d");
        //@ts-ignore
        contentsContext.willReadFrequently = true;

        this.fdBuffer = drawingContext!.createImageData(
            this.options.solver.size,
            this.options.solver.size,
        );

        this.initFluidSolver();
        this.initScene();

        const normal = new THREE.Vector3(0, 0, 1);
        normal.applyEuler(this.group!.rotation);

        this.intersectionHelper = getIntersectionHelper(
            normal,
            0,
            this.options.plane.size,
            this.camera,
        );
        this.update();

        if (DEBUG) {
            Salad.Utils.addToBody(this.drawingCanvas, this.alphaCanvas, this.contentsCanvas);
        }

        this.tool = getTool(this.fluidSolver);
        this.sounds = getSoundHelperForMaterialAndTool(this.options.sound, this.assetManager);
    }

    public updateToolSettings(toolSettings: Salad.DrawingToolSetting): void {
        this.tool = getTool(this.fluidSolver, toolSettings);
    }
    public update() {
        this.renderScene();
        this.fluidSolver!.velocityStep();
        this.fluidSolver!.densityStep();
        this.renderFluid();
    }

    private renderFluid() {
        const context = this.drawingCanvas!.getContext("2d");
        context!.clearRect(0, 0, this.options.solver.size, this.options.solver.size);

        // and then draw the last frame's buffer
        context!.putImageData(this.fdBuffer!, 0, 0);

        if (this.options.alphaMap && this.options.alphaMap.enabled) {
            const data = this.fdBuffer!.data;
            const channel = this.options.alphaMap.channel;
            for (var x = 0, len = data.length; x < len; x += 4) {
                data[x] = channel(data[x]);
                data[x + 1] = channel(data[x + 1]);
                data[x + 2] = channel(data[x + 2]);
                data[x + 3] = 255;
            }
            const alphaContext = this.alphaCanvas!.getContext("2d");
            alphaContext!.putImageData(this.fdBuffer!, 0, 0);
        }

        // Render fluid
        for (let i = 1; i <= this.options.solver.size; i++) {
            for (let j = 1; j <= this.options.solver.size; j++) {
                const index = (i - 1 + (j - 1) * this.options.solver.size) * 4;

                // Draw density
                let density = this.fluidSolver.getDensityAt(i, j);
                const color = (1 - density) * 255;

                this.fdBuffer!.data[index] = color;
                this.fdBuffer!.data[index + 1] = color;
                this.fdBuffer!.data[index + 2] = color;
                this.fdBuffer!.data[index + 3] = 255;
            }
        }
    }

    private initScene() {
        this.renderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: true,
        });
        this.options.container!.appendChild(this.renderer.domElement);
        this.alphaTexture = new THREE.CanvasTexture(this.alphaCanvas);
        const w = this.options.container.clientWidth;
        const h = this.options.container.clientHeight;
        this.renderer.setSize(w, h);
        this.camera = new THREE.PerspectiveCamera(75, w / h, 0.1, 20);
        this.camera.position.set(0, -0.666, 3.75);
        this.scene = new THREE.Scene();
        const light = new THREE.DirectionalLight(
            this.options.lights.directional.color,
            this.options.lights.directional.intensity,
        );
        light.position.set(0.5, 0.5, 1);
        light.lookAt(0, 0, 0);
        this.scene.add(light);
        const ambientLight = new THREE.AmbientLight(
            this.options.lights.ambient.color,
            this.options.lights.ambient.intensity,
        );
        this.scene.add(ambientLight);

        let geometry = new THREE.PlaneGeometry(
            this.options.plane.size,
            this.options.plane.size,
            this.options.plane.numSegments,
            this.options.plane.numSegments,
        );
        this.bumpTexture = new THREE.CanvasTexture(this.drawingCanvas);

        const materialAbove = new THREE.MeshPhysicalMaterial({
            color: this.options.material.color,
            specularIntensity: this.options.material.specularIntensity,
            specularColor: this.options.material.specularColor,
            roughness: this.options.material.roughness,
            metalness: this.options.material.metalness,
            reflectivity: this.options.material.reflectivity,
            transparent: this.options.alphaMap.enabled,
        });
        if (this.options.bump.enabled) {
            materialAbove.bumpMap = this.bumpTexture;
            materialAbove.bumpScale = this.options.bump.scale;
        }
        if (this.options.displacement.enabled) {
            materialAbove.displacementMap = this.bumpTexture;
            materialAbove.displacementScale = this.options.displacement.scale;
        }
        if (this.options.alphaMap.enabled) {
            materialAbove.alphaMap = this.alphaTexture;
        }
        this.meshAbove = new THREE.Mesh(geometry, materialAbove);
        const materialBelow = new THREE.MeshBasicMaterial({
            color: this.options.colorBelow,
            opacity: 0.1,
        });
        this.meshBelow = new THREE.Mesh(geometry, materialBelow);
        this.group = new THREE.Group();
        this.group.rotateX(-0.25);

        this.meshBelow.position.z = this.options.meshBelowZPosition;
        this.group.add(this.meshAbove);
        this.group.add(this.meshBelow);
        this.scene.add(this.group);
    }

    private renderScene() {
        this.renderer!.render(this.scene!, this.camera!);
        this.bumpTexture!.needsUpdate = true;
        this.alphaTexture!.needsUpdate = true;
    }

    private initFluidSolver() {
        this.fluidSolver = new FluidSolver({
            solverSize: this.options.solver.size,
            timeStep: this.options.solver.timeStep,
            iterations: this.options.solver.iterations,
            diffusionSpeed: this.options.solver.diffusionSpeed,
            densityProvider: this.options.density.densityProvider,
        });
        this.fluidSolver!.resetVelocity();
        this.fluidSolver!.resetDensity();
    }

    public onMouseUp(): void {
        this.isMouseDown = false;
        this.oldI = undefined;
        this.oldJ = undefined;
        this.sounds.updateContinuousForce(0);
    }

    public stopSound(): void {
        this.sounds.stop();
    }

    public onMouseDown(): void {
        this.isMouseDown = true;
        this.sounds.updateContinuousForce(1);
        this.tool.start();
    }

   
    private updateVelocity(i: number, j: number): void {
        const oldI = this.oldI || i;
        const oldJ = this.oldJ || j;

        // Mouse velocity
        const du = i - oldI;
        const dv = j - oldJ;

        // no point lerping this one, it looks fine without

        const size = this.options.drawing.fingerSize;

        const newVelocity = {
            x: du * this.options.drawing.velocityScale,
            y: dv * this.options.drawing.velocityScale,
        };

        for (let di = -size * 2; di <= size * 2; di++) {
            for (let dj = -size * 2; dj <= size * 2; dj++) {
                const ix = Math.round(i + di);
                const iy = Math.round(j + dj);
                this.tool.updateVelocity(ix, iy, newVelocity);
            }
        }
    }

    
    private draw(i: number, j: number): void {
        const oldI = this.oldI || i;
        const oldJ = this.oldJ || j;

        const DISTANCE_TO_STEPS = 10;
        const distanceSqr = (i - oldI) * (i - oldI) + (j - oldJ) * (j - oldJ);

        // draw pixels under the mouse
        const MIN_STEPS = 1;
        const MAX_STEPS = 28;

        const numSteps = Math.max(Math.min(distanceSqr * DISTANCE_TO_STEPS, MAX_STEPS), MIN_STEPS);

        const size = this.options.drawing.fingerSize;

        for (let n = 0; n <= numSteps; n++) {
            const t = n / numSteps;
            const iDraw = Math.floor(oldI * (1 - t) + i * t);
            const jDraw = Math.floor(oldJ * (1 - t) + j * t);

            for (let di = -size; di <= size; di++) {
                for (let dj = -size; dj <= size; dj++) {
                    if ((di * di + dj * dj) / (size * size) < 1) {
                        const drawingVal =
                            this.options.drawing.pressure +
                            (2 * Math.random() - 1) * this.options.drawing.randomness;
                        const ix = Math.round(iDraw + di);
                        const iy = Math.round(jDraw + dj);
                        this.tool.updateDensity(ix, iy, drawingVal);
                    }
                }
            }
        }
    }
    public onMouseMove(p: { x: number; y: number }): void {
        if (this.isMouseDown) {
            this.tool.updateMousePos(p);
            const intersection = this.intersectionHelper.getIntersectionFromRendererPos(p);
            if (intersection) {
                const i = intersection.uv.x * this.options.solver.size;
                const j = intersection.uv.y * this.options.solver.size;

                this.updateVelocity(i, j);
                this.draw(i, j);

                this.oldI = i;
                this.oldJ = j;
            }
            this.sounds.updateContinuousForceUsingPositions(this.prevPoint, p, 0.0005, 0.01);
            this.prevPoint = p;
        }
    }

    private async drawDrawable(drawable: Salad.Materials.Drawable): Promise<void> {
        // -1 to 1
        const rendererPos = {
            x: 2 * drawable.position.x - 1,
            y: -2 * drawable.position.y + 1,
        };
        const intersection = this.intersectionHelper.getIntersectionFromRendererPos(rendererPos);
        const image: HTMLImageElement = await getImage(drawable.src, this.assetManager);
        MaterialDrawer.draw(this.contentsCanvas, image, intersection.uv, drawable.config, {
            perspective: false,
        });
    }

    private async drawDrawablesInContent(drawables: Salad.Materials.Drawable[]) {
        clrCanvas(this.contentsCanvas);
        const contentsCtx = this.contentsCanvas.getContext("2d");

        // draw them one by one
        await drawables.reduce(async (memo: Promise<void>, currentDrawable: Salad.Materials.Drawable) => {
            await memo;
            await this.drawDrawable(currentDrawable);
        }, Promise.resolve());

        const data = contentsCtx.getImageData(
            0,
            0,
            this.contentsCanvas.width,
            this.contentsCanvas.height,
        ).data;

        this.fluidSolver.updateDrawables(data);
    }

    public updateDrawables(drawables: Salad.Materials.Drawable[]): void {
        this.drawDrawablesInContent(drawables);
    }

    public reset(): void {
        clrCanvas(this.contentsCanvas);
        const contentsCtx = this.contentsCanvas.getContext("2d");

        const data = contentsCtx.getImageData(
            0,
            0,
            this.contentsCanvas.width,
            this.contentsCanvas.height,
        ).data;

        this.fluidSolver.updateDrawables(data);

        this.fluidSolver!.resetDensity();
        this.fluidSolver!.resetVelocity();
    }

    public onObjectAccepted(): void {
        this.sounds.playSingle();
    }

    public destroy(): void {
        this.drawingCanvas.remove();
        this.alphaCanvas.remove();
        this.contentsCanvas.remove();
        this.intersectionHelper!.destroy();
        (this.meshAbove!.material as THREE.Material).dispose();
        this.meshAbove!.geometry.dispose();
        (this.meshBelow!.material as THREE.Material).dispose();
        this.meshBelow!.geometry.dispose();
        this.sounds.destroy();
    }
}
**/