// Direct port of ../src/navierstokes/FluidSolver.ts (Jos Stam's stable fluids) to C.
// Single global instance — mirrors how the JS version is used (one fluid per app).
#include <stdlib.h>
#include <string.h>
#include <emscripten/emscripten.h>

#define BOUNDARY_NONE 0
#define BOUNDARY_LEFT_RIGHT 1
#define BOUNDARY_TOP_BOTTOM 2

static int size = 0;
static int cellCount = 0;
static double timeStep = 0;
static int iterations = 0;
static double diffusionSpeed = 0;
static double viscosity = 0;
static double velocityDamping = 0;
static double densityRecovery = 0;

static double h, halfH, halfOverH, dt0;

static double *u = NULL, *v = NULL, *uOld = NULL, *vOld = NULL;
static double *density = NULL, *densityOld = NULL;
static double *bgDensity = NULL; // background/initial density per cell, fixed at init time
static double originalDensitySum = 0;

static inline int idx(int i, int j) {
    return i + (size + 2) * j;
}

static void set_boundary(int b, double *x) {
    for (int i = 1; i <= size; i++) {
        x[idx(0, i)] = b == BOUNDARY_LEFT_RIGHT ? -x[idx(1, i)] : x[idx(1, i)];
        x[idx(size + 1, i)] = b == BOUNDARY_LEFT_RIGHT ? -x[idx(size, i)] : x[idx(size, i)];
        x[idx(i, 0)] = b == BOUNDARY_TOP_BOTTOM ? -x[idx(i, 1)] : x[idx(i, 1)];
        x[idx(i, size + 1)] = b == BOUNDARY_TOP_BOTTOM ? -x[idx(i, size)] : x[idx(i, size)];
    }
    x[idx(0, 0)] = 0.5 * (x[idx(1, 0)] + x[idx(0, 1)]);
    x[idx(0, size + 1)] = 0.5 * (x[idx(1, size + 1)] + x[idx(0, size)]);
    x[idx(size + 1, 0)] = 0.5 * (x[idx(size, 0)] + x[idx(size + 1, 1)]);
    x[idx(size + 1, size + 1)] = 0.5 * (x[idx(size, size + 1)] + x[idx(size + 1, size)]);
}

static void linear_solve(int b, double *x, double *x0, double a, double c) {
    double invC = 1.0 / c;
    for (int k = 0; k < iterations; k++) {
        for (int i = 1; i <= size; i++) {
            for (int j = 1; j <= size; j++) {
                int ai = idx(i, j);
                int below = ai + (size + 2);
                int above = ai - (size + 2);
                x[ai] = (x0[ai] + a * (x[ai - 1] + x[ai + 1] + x[above] + x[below])) * invC;
            }
        }
        set_boundary(b, x);
    }
}

static void diffuse(int b, double *x, double *x0, double d) {
    linear_solve(b, x, x0, d, 1.0 + 4 * d);
}

static void add_source(double *x, double *s) {
    for (int i = 0; i < cellCount; i++) x[i] += s[i] * timeStep;
}

static void advect(int b, double *d, double *d0, double *velU, double *velV) {
    for (int i = 1; i <= size; i++) {
        for (int j = 1; j <= size; j++) {
            int ai = idx(i, j);

            double x = i - dt0 * velU[ai];
            double y = j - dt0 * velV[ai];

            if (x < 0.5) x = 0.5;
            if (x > size + 0.5) x = size + 0.5;
            int i0 = (int) x;
            int i1 = i0 + 1;

            if (y < 0.5) y = 0.5;
            if (y > size + 0.5) y = size + 0.5;
            int j0 = (int) y;
            int j1 = j0 + 1;

            double s1 = x - i0;
            double s0 = 1 - s1;
            double t1 = y - j0;
            double t0 = 1 - t1;

            d[ai] = s0 * (t0 * d0[idx(i0, j0)] + t1 * d0[idx(i0, j1)]) +
                    s1 * (t0 * d0[idx(i1, j0)] + t1 * d0[idx(i1, j1)]);
        }
    }
    set_boundary(b, d);
}

static void project(double *velU, double *velV, double *p, double *div) {
    for (int i = 1; i <= size; i++) {
        for (int j = 1; j <= size; j++) {
            int ai = idx(i, j);
            int below = ai + (size + 2);
            int above = ai - (size + 2);
            div[ai] = -halfH * (velU[ai + 1] - velU[ai - 1] + velV[below] - velV[above]);
            p[ai] = 0;
        }
    }

    set_boundary(BOUNDARY_NONE, div);
    set_boundary(BOUNDARY_NONE, p);

    linear_solve(BOUNDARY_NONE, p, div, 1, 4);

    for (int i = 1; i <= size; i++) {
        for (int j = 1; j <= size; j++) {
            int ai = idx(i, j);
            int below = ai + (size + 2);
            int above = ai - (size + 2);
            velU[ai] -= halfOverH * (p[ai + 1] - p[ai - 1]);
            velV[ai] -= halfOverH * (p[below] - p[above]);
        }
    }

    set_boundary(BOUNDARY_LEFT_RIGHT, velU);
    set_boundary(BOUNDARY_TOP_BOTTOM, velV);
}

static void fill_gaps(void) {
    const double VALUES_TO_FILL = 0.95;
    const double MULTIPLIER = 0.9;
    for (int i = 0; i < cellCount; i++) {
        if (density[i] > VALUES_TO_FILL) density[i] *= MULTIPLIER;
    }
}

static void enforce_sum(void) {
    double currentSum = 0;
    for (int i = 0; i < cellCount; i++) currentSum += density[i];
    double delta = (currentSum - originalDensitySum) / cellCount;
    for (int i = 0; i < cellCount; i++) density[i] -= delta;
}

static void swap(double **a, double **b) {
    double *tmp = *a;
    *a = *b;
    *b = tmp;
}

EMSCRIPTEN_KEEPALIVE
void fs_init(int solverSize, double ts, int iters, double diffSpeed, double visc,
             double velDamp, double densRecovery, double *initialDensity) {
    free(u); free(v); free(uOld); free(vOld);
    free(density); free(densityOld); free(bgDensity);

    size = solverSize;
    timeStep = ts;
    iterations = iters;
    diffusionSpeed = diffSpeed;
    viscosity = visc;
    velocityDamping = velDamp;
    densityRecovery = densRecovery;

    cellCount = (size + 2) * (size + 2);
    dt0 = timeStep * size;
    h = 1.0 / size;
    halfH = 0.5 * h;
    halfOverH = 0.5 / h;

    u = calloc(cellCount, sizeof(double));
    v = calloc(cellCount, sizeof(double));
    uOld = calloc(cellCount, sizeof(double));
    vOld = calloc(cellCount, sizeof(double));
    density = malloc(cellCount * sizeof(double));
    densityOld = malloc(cellCount * sizeof(double));
    bgDensity = malloc(cellCount * sizeof(double));

    memcpy(bgDensity, initialDensity, cellCount * sizeof(double));
    memcpy(density, bgDensity, cellCount * sizeof(double));
    memcpy(densityOld, bgDensity, cellCount * sizeof(double));

    originalDensitySum = 0;
    for (int i = 0; i < cellCount; i++) originalDensitySum += bgDensity[i];
}

EMSCRIPTEN_KEEPALIVE
void fs_update_density(int ix, int iy, double drawingVal, int updateOld) {
    if (ix < 0 || ix > size || iy < 0 || iy > size) return;
    density[idx(ix, iy)] = drawingVal;
    if (updateOld) densityOld[idx(ix, iy)] = drawingVal;
}

EMSCRIPTEN_KEEPALIVE
void fs_update_velocity(int ix, int iy, double uVal, double vVal) {
    if (ix < 0 || ix > size || iy < 0 || iy > size) return;
    uOld[idx(ix, iy)] = uVal;
    vOld[idx(ix, iy)] = vVal;
}

EMSCRIPTEN_KEEPALIVE
double fs_get_density_at(int i, int j) {
    return density[idx(i, j)];
}

EMSCRIPTEN_KEEPALIVE
double* fs_get_density_ptr(void) {
    return density;
}

EMSCRIPTEN_KEEPALIVE
void fs_density_step(void) {
    add_source(density, densityOld);

    swap(&density, &densityOld);
    diffuse(BOUNDARY_NONE, density, densityOld, diffusionSpeed);

    swap(&density, &densityOld);
    advect(BOUNDARY_NONE, density, densityOld, u, v);

    fill_gaps();
    enforce_sum();

    if (densityRecovery > 0) {
        for (int i = 0; i < cellCount; i++) {
            density[i] += (bgDensity[i] - density[i]) * densityRecovery;
        }
    }

    // Reset for next step — no continuous background source (see NavierStokes fix history).
    for (int i = 0; i < cellCount; i++) densityOld[i] = 0;
}

EMSCRIPTEN_KEEPALIVE
void fs_velocity_step(void) {
    add_source(u, uOld);
    add_source(v, vOld);

    swap(&u, &uOld);
    diffuse(BOUNDARY_LEFT_RIGHT, u, uOld, viscosity);

    swap(&v, &vOld);
    diffuse(BOUNDARY_TOP_BOTTOM, v, vOld, viscosity);

    project(u, v, uOld, vOld);
    swap(&u, &uOld);
    swap(&v, &vOld);

    advect(BOUNDARY_LEFT_RIGHT, u, uOld, uOld, vOld);
    advect(BOUNDARY_TOP_BOTTOM, v, vOld, uOld, vOld);

    project(u, v, uOld, vOld);

    if (velocityDamping > 0) {
        double retain = 1.0 - velocityDamping;
        for (int i = 0; i < cellCount; i++) {
            u[i] *= retain;
            v[i] *= retain;
        }
    }

    for (int i = 0; i < cellCount; i++) {
        uOld[i] = 0;
        vOld[i] = 0;
    }
}

EMSCRIPTEN_KEEPALIVE
void fs_reset_density(void) {
    memcpy(density, bgDensity, cellCount * sizeof(double));
}

EMSCRIPTEN_KEEPALIVE
void fs_reset_velocity(void) {
    memset(u, 0, cellCount * sizeof(double));
    memset(v, 0, cellCount * sizeof(double));
}
