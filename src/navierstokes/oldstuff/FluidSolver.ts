/**
 import { FluidSolverOptions, IDensityProvider } from "./types";

export class FluidSolver {
    // Boundaries enumeration.
    static BOUNDARY_NONE = 0;
    static BOUNDARY_LEFT_RIGHT = 1;
    static BOUNDARY_TOP_BOTTOM = 2;

    private densityProvider: IDensityProvider;
    private size: number;
    private timeStep: number;

    // Number of iterations to use in the Gauss-Seidel method in linearSolve()
    private iterations: number;

    private cellCount: number = 0;
    private tmp: number[] | null = null;
    private u: number[] = [];
    private v: number[] = [];
    private uOld: number[] = [];
    private vOld: number[] = [];
    private density: number[] = [];
    private densityOld: number[] = [];
    private diffusionSpeed: number = 0;
    private originalDensitySum: number = 0;

    private contentsData: Uint8ClampedArray | undefined;

    private h: number;
    private halfH: number;
    private halfOverH: number;
    private dt0: number;

   
    constructor(options: FluidSolverOptions) {
        this.size = options.solverSize;
        this.timeStep = options.timeStep;
        this.iterations = options.iterations;
        this.densityProvider = options.densityProvider;
        this.diffusionSpeed = options.diffusionSpeed;

        // Two extra cells in each dimension for the boundaries
        this.cellCount = (this.size + 2) * (this.size + 2);

        // Values for current simulation step
        this.u = new Array(this.cellCount); // Velocity x
        this.v = new Array(this.cellCount); // Velocity y
        this.density = new Array(this.cellCount); // Density

        // Values from the last simulation step
        this.uOld = new Array(this.cellCount);
        this.vOld = new Array(this.cellCount);
        this.densityOld = new Array(this.cellCount);

        this.dt0 = this.timeStep * this.size;
        this.h = 1.0 / this.size;
        this.halfH = 0.5 * this.h;
        this.halfOverH = 0.5 / this.h;

        for (let i = 0; i < this.cellCount; i++) {
            //initialize all values
            const density = this.getInitialDensityAtIndex(i);
            this.density[i] = density;
            this.densityOld[i] = density;

            this.u[i] = 0;
            this.v[i] = 0;

            this.uOld[i] = 0;
            this.vOld[i] = 0;

            this.originalDensitySum += density;
        }
    }

    public updateDensity(
        ix: number,
        iy: number,
        drawingVal: number,
        updateOld: boolean = false,
    ): void {
        if (ix < 0 || ix > this.size || iy < 0 || iy > this.size) {
            return;
        }
        this.density[this.getArrayIndex(ix, iy)] = drawingVal;
        if (updateOld) {
            this.densityOld[this.getArrayIndex(ix, iy)] = drawingVal;
        }
    }

    public updateVelocity(ix: number, iy: number, u: number, v: number): void {
        if (ix < 0 || ix > this.size || iy < 0 || iy > this.size) {
            return;
        }
        this.uOld[this.getArrayIndex(ix, iy)] = u;
        this.vOld[this.getArrayIndex(ix, iy)] = v;
    }

    // note: i goes from 0 to (n + 2) * (n + 2)
    protected getInitialDensityAtIndex(i: number): number {
        let ix = Math.floor(i / (this.size + 2));
        let iy = i - ix * (this.size + 2);
        if (ix == 0 || ix == this.size + 1 || iy == 0 || iy == this.size + 1) {
            return 0;
        }
        ix -= 1;
        iy -= 1;
        // from 0 to n now
        return this.densityProvider.getAt(ix, iy);
    }

    public getDensityAt(i: number, j: number): number {
        const cellIndex = this.getArrayIndex(i, j);
        return this.density[cellIndex];
    }

   
    private getArrayIndex(i: number, j: number): number {
        return i + (this.size + 2) * j;
    }

    public densityStep(): void {
        this.addSource(this.density, this.densityOld);

        this.swapD();
        this.diffuse(FluidSolver.BOUNDARY_NONE, this.density, this.densityOld, this.diffusionSpeed);

        this.swapD();
        this.advect(FluidSolver.BOUNDARY_NONE, this.density, this.densityOld, this.u, this.v);

        this.fillGaps();
        this.enforceSum();

        this.applyDrawables();

        // Reset for next step
        for (let i = 0; i < this.cellCount; i++) {
            this.densityOld[i] = this.getInitialDensityAtIndex(i);
        }
    }

    public updateDrawables(data: Uint8ClampedArray): void {
        this.contentsData = data;
    }

    private applyDrawables(): void {
        for (let i = 1; i <= this.size; i++) {
            for (let j = 1; j <= this.size; j++) {
                const indexInData = (i - 1 + (j - 1) * this.size) * 4;
                const pixelDataAlpha = this.contentsData ? this.contentsData[indexInData + 3] : 0;
                if (pixelDataAlpha > 0) {
                    const index = this.getArrayIndex(i, j);
                    this.density[index] = 1;
                    this.v[index] = 0;
                    this.u[index] = 0;
                }
            }
        }
    }

    public velocityStep(): void {
        this.addSource(this.u, this.uOld);
        this.addSource(this.v, this.vOld);

        this.swapU();
        this.diffuse(FluidSolver.BOUNDARY_LEFT_RIGHT, this.u, this.uOld);

        this.swapV();
        this.diffuse(FluidSolver.BOUNDARY_TOP_BOTTOM, this.v, this.vOld);

        this.project(this.u, this.v, this.uOld, this.vOld);
        this.swapU();
        this.swapV();

        this.advect(FluidSolver.BOUNDARY_LEFT_RIGHT, this.u, this.uOld, this.uOld, this.vOld);
        this.advect(FluidSolver.BOUNDARY_TOP_BOTTOM, this.v, this.vOld, this.uOld, this.vOld);

        this.project(this.u, this.v, this.uOld, this.vOld);

        // Reset for next step
        for (let i = 0; i < this.cellCount; i++) {
            this.uOld[i] = 0;
            this.vOld[i] = 0;
        }
    }

    public resetDensity(): void {
        for (let i = 0; i < this.cellCount; i++) {
            this.density[i] = this.getInitialDensityAtIndex(i);
        }
    }

    public resetVelocity(): void {
        for (let i = 0; i < this.cellCount; i++) {
            this.v[i] = 0;
            this.u[i] = 0;
        }
    }

    protected swapU(): void {
        this.tmp = this.u;
        this.u = this.uOld;
        this.uOld = this.tmp;
    }

    protected swapV(): void {
        this.tmp = this.v;
        this.v = this.vOld;
        this.vOld = this.tmp;
    }

   
    protected swapD(): void {
        this.tmp = this.density;
        this.density = this.densityOld;
        this.densityOld = this.tmp;
    }

    protected addSource(x: number[], s: number[]): void {
        for (let i = 0; i < this.cellCount; i++) {
            x[i] += s[i] * this.timeStep;
        }
    }

    protected diffuse(b: number, x: number[], x0: number[], d: number = 0): void {
        this.linearSolve(b, x, x0, d, 1.0 + 4 * d);
    }

    
    protected fillGaps(): void {
        // anything higher than this will be reduced to "fill-in the gaps"
        const VALUES_TO_FILL = 0.95;
        // multiply it by this each frame to reduce it
        const MULTIPLIER = 0.9;

        for (let i = 0; i < this.cellCount; i++) {
            // ensure that empty areas are filled in
            if (this.density[i] > VALUES_TO_FILL) {
                this.density[i] *= MULTIPLIER;
            }
        }
    }

 
    protected enforceSum(): void {
        let currentSum = 0;
        for (let i = 0; i < this.cellCount; i++) {
            currentSum += this.density[i];
        }
        const delta = (currentSum - this.originalDensitySum) / this.cellCount;
        for (let i = 0; i < this.cellCount; i++) {
            this.density[i] -= delta;
        }
    }

    
    protected advect(b: number, d: number[], d0: number[], u: number[], v: number[]): void {
        const dt0 = this.dt0;
        for (let i = 1; i <= this.size; i++) {
            for (let j = 1; j <= this.size; j++) {
                const arrayIndex = this.getArrayIndex(i, j);

                let x = i - dt0 * u[arrayIndex];
                let y = j - dt0 * v[arrayIndex];

                if (x < 0.5) x = 0.5;
                if (x > this.size + 0.5) x = this.size + 0.5;

                const i0 = x | x;
                const i1 = i0 + 1;

                if (y < 0.5) y = 0.5;
                if (y > this.size + 0.5) y = this.size + 0.5;

                const j0 = y | y;
                const j1 = j0 + 1;
                const s1 = x - i0;
                const s0 = 1 - s1;
                const t1 = y - j0;
                const t0 = 1 - t1;

                d[arrayIndex] =
                    s0 *
                        (t0 * d0[this.getArrayIndex(i0, j0)] +
                            t1 * d0[this.getArrayIndex(i0, j1)]) +
                    s1 *
                        (t0 * d0[this.getArrayIndex(i1, j0)] + t1 * d0[this.getArrayIndex(i1, j1)]);
            }
        }

        this.setBoundary(b, d);
    }

   
    protected project(u: number[], v: number[], p: number[], div: number[]): void {
        // Calculate the gradient field

        const halfH = this.halfH;
        const halfOverH = this.halfOverH;

        for (let i = 1; i <= this.size; i++) {
            for (let j = 1; j <= this.size; j++) {
                const arrayIndex = this.getArrayIndex(i, j);
                const arrayIndexBelow = arrayIndex + (this.size + 2);
                const arrayIndexAbove = arrayIndex - (this.size + 2);

                div[arrayIndex] =
                    -halfH *
                    (u[arrayIndex + 1] -
                        u[arrayIndex - 1] +
                        v[arrayIndexBelow] -
                        v[arrayIndexAbove]);

                p[this.getArrayIndex(i, j)] = 0;
            }
        }

        this.setBoundary(FluidSolver.BOUNDARY_NONE, div);
        this.setBoundary(FluidSolver.BOUNDARY_NONE, p);

        // Solve the Poisson equations
        this.linearSolve(FluidSolver.BOUNDARY_NONE, p, div, 1, 4);

        // Subtract the gradient field from the velocity field to get a mass conserving velocity field.
        for (let i = 1; i <= this.size; i++) {
            for (let j = 1; j <= this.size; j++) {
                const arrayIndex = this.getArrayIndex(i, j);
                const arrayIndexBelow = arrayIndex + (this.size + 2);
                const arrayIndexAbove = arrayIndex - (this.size + 2);

                u[arrayIndex] -= halfOverH * (p[arrayIndex + 1] - p[arrayIndex - 1]);
                v[arrayIndex] -= halfOverH * (p[arrayIndexBelow] - p[arrayIndexAbove]);
            }
        }

        this.setBoundary(FluidSolver.BOUNDARY_LEFT_RIGHT, u);
        this.setBoundary(FluidSolver.BOUNDARY_TOP_BOTTOM, v);
    }

   
    protected linearSolve(b: number, x: number[], x0: number[], a: number, c: number): void {
        const invC = 1 / c;

        for (let k = 0; k < this.iterations; k++) {
            for (let i = 1; i <= this.size; i++) {
                for (let j = 1; j <= this.size; j++) {
                    const arrayIndex = this.getArrayIndex(i, j);
                    const arrayIndexBelow = arrayIndex + (this.size + 2);
                    const arrayIndexAbove = arrayIndex - (this.size + 2);

                    x[arrayIndex] =
                        (x0[arrayIndex] +
                            a *
                                (x[arrayIndex - 1] +
                                    x[arrayIndex + 1] +
                                    x[arrayIndexAbove] +
                                    x[arrayIndexBelow])) *
                        invC;
                }
            }

            this.setBoundary(b, x);
        }
    }

    
    protected setBoundary(b: number, x: number[]): void {
        for (let i = 1; i <= this.size; i++) {
            x[this.getArrayIndex(0, i)] =
                b === FluidSolver.BOUNDARY_LEFT_RIGHT
                    ? -x[this.getArrayIndex(1, i)]
                    : x[this.getArrayIndex(1, i)];

            x[this.getArrayIndex(this.size + 1, i)] =
                b === FluidSolver.BOUNDARY_LEFT_RIGHT
                    ? -x[this.getArrayIndex(this.size, i)]
                    : x[this.getArrayIndex(this.size, i)];

            x[this.getArrayIndex(i, 0)] =
                b === FluidSolver.BOUNDARY_TOP_BOTTOM
                    ? -x[this.getArrayIndex(i, 1)]
                    : x[this.getArrayIndex(i, 1)];

            x[this.getArrayIndex(i, this.size + 1)] =
                b === FluidSolver.BOUNDARY_TOP_BOTTOM
                    ? -x[this.getArrayIndex(i, this.size)]
                    : x[this.getArrayIndex(i, this.size)];
        }

        x[this.getArrayIndex(0, 0)] =
            0.5 * (x[this.getArrayIndex(1, 0)] + x[this.getArrayIndex(0, 1)]);
        x[this.getArrayIndex(0, this.size + 1)] =
            0.5 * (x[this.getArrayIndex(1, this.size + 1)] + x[this.getArrayIndex(0, this.size)]);
        x[this.getArrayIndex(this.size + 1, 0)] =
            0.5 * (x[this.getArrayIndex(this.size, 0)] + x[this.getArrayIndex(this.size + 1, 1)]);
        x[this.getArrayIndex(this.size + 1, this.size + 1)] =
            0.5 *
            (x[this.getArrayIndex(this.size, this.size + 1)] +
                x[this.getArrayIndex(this.size + 1, this.size)]);
    }
}
**/