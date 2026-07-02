import * as THREE from 'three'

const SIZE = 200
const COLS = 2

const DEBUG = false;

function h2f(h: number): number {
    const s = (h & 0x8000) >> 15
    const e = (h & 0x7C00) >> 10
    const m =  h & 0x03FF
    if (e === 0)  return (s ? -1 : 1) * Math.pow(2, -14) * (m / 1024)
    if (e === 31) return m ? NaN : (s ? -Infinity : Infinity)
    return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + m / 1024)
}

export class DebugViewer {
    private canvases:  Map<string, HTMLCanvasElement> = new Map()
    private container: HTMLDivElement | null = null

    public add(name: string, rt: THREE.WebGLRenderTarget, renderer: THREE.WebGLRenderer) {

        if(!DEBUG){
            return;
        }
        if (!this.canvases.has(name)) this.addCanvas(name, rt.width, rt.height)

        const canvas = this.canvases.get(name)!
        const ctx    = canvas.getContext('2d')!
        const n      = rt.width * rt.height * 4
        const img    = ctx.createImageData(rt.width, rt.height)

        if (rt.texture.type === THREE.HalfFloatType) {
            const buf = new Uint16Array(n)
            renderer.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, buf)
            this.writeFlipped(rt.width, rt.height, (src, dst) => {
                // Amplify 10× around 0.5 so small wave ripples are visible
                img.data[dst]     = Math.min(255, Math.max(0, (h2f(buf[src])     - 0.5) * 10 * 255 + 128))
                img.data[dst + 1] = Math.min(255, Math.max(0, (h2f(buf[src + 1]) - 0.5) * 10 * 255 + 128))
                img.data[dst + 2] = Math.min(255, Math.max(0, (h2f(buf[src + 2]) - 0.5) * 10 * 255 + 128))
                img.data[dst + 3] = 255
            })
        } else if (rt.texture.type === THREE.FloatType) {
            const buf = new Float32Array(n)
            renderer.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, buf)
            this.writeFlipped(rt.width, rt.height, (src, dst) => {
                img.data[dst]     = Math.min(255, Math.max(0, buf[src]     * 255))
                img.data[dst + 1] = Math.min(255, Math.max(0, buf[src + 1] * 255))
                img.data[dst + 2] = Math.min(255, Math.max(0, buf[src + 2] * 255))
                img.data[dst + 3] = 255
            })
        } else {
            const buf = new Uint8Array(n)
            renderer.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, buf)
            this.writeFlipped(rt.width, rt.height, (src, dst) => {
                img.data[dst]     = buf[src]
                img.data[dst + 1] = buf[src + 1]
                img.data[dst + 2] = buf[src + 2]
                img.data[dst + 3] = 255
            })
        }

        ctx.putImageData(img, 0, 0)
        ctx.font = 'bold 12px sans-serif'
        ctx.fillStyle = 'lime'
        ctx.fillText(name, 2, 14)
    }

    private writeFlipped(w: number, h: number, copy: (src: number, dst: number) => void) {
        for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++)
                copy(((h - 1 - y) * w + x) * 4, (y * w + x) * 4)
    }

    private addCanvas(name: string, width: number, height: number) {
        if (!this.container) {
            this.container = document.createElement('div')
            this.container.style.cssText = `
                position: fixed;
                left: 0;
                bottom: 0;
                z-index: 9999;
                display: grid;
                grid-template-columns: repeat(${COLS}, ${SIZE}px);
                grid-auto-rows: ${SIZE}px;
                gap: 2px;
                background: black;
                pointer-events: none;
            `
            document.body.appendChild(this.container)
            console.log('[DebugViewer] container created', this.container)
        }

        const c = document.createElement('canvas')
        c.width  = width
        c.height = height
        c.style.cssText = `width: ${SIZE}px; height: ${SIZE}px; image-rendering: pixelated;`

        const label = document.createElement('div')
        label.style.cssText = 'position: relative; border: 1px solid lime;'
        label.appendChild(c)
        this.container.appendChild(label)

        this.canvases.set(name, c)
        console.log('[DebugViewer] canvas created for', name)
    }
}
