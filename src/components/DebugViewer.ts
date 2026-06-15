import * as THREE from 'three'

export class DebugViewer {
    private canvases: Map<string, HTMLCanvasElement> = new Map()
    private static SIZE = 256

    public add(name: string, rt: THREE.WebGLRenderTarget, renderer: THREE.WebGLRenderer) {
        if (!this.canvases.has(name)) this.addCanvas(name, rt.width, rt.height)

        const canvas  = this.canvases.get(name)!
        const ctx     = canvas.getContext('2d')!
        const pixels  = rt.width * rt.height * 4
        const isFloat = (rt.texture.type === THREE.FloatType || rt.texture.type === THREE.HalfFloatType)

        const img = ctx.createImageData(rt.width, rt.height)

        if (isFloat) {
            const buf = new Float32Array(pixels)
            renderer.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, buf)
            this.writeFlipped(rt.width, rt.height, (src, dst) => {
                // Wave sim stores 0.5 = calm; remap to 0–255
                img.data[dst]     = buf[src]     * 255
                img.data[dst + 1] = buf[src + 1] * 255
                img.data[dst + 2] = buf[src + 2] * 255
                img.data[dst + 3] = 255
            })
        } else {
            const buf = new Uint8Array(pixels)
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

    // WebGL origin is bottom-left, canvas is top-left — flip Y while copying.
    private writeFlipped(w: number, h: number, copy: (src: number, dst: number) => void) {
        for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++)
                copy(((h - 1 - y) * w + x) * 4, (y * w + x) * 4)
    }

    private addCanvas(name: string, width: number, height: number) {
        const c = document.createElement('canvas')
        c.width  = width
        c.height = height
        c.style.cssText = `
            position: fixed;
            width: ${DebugViewer.SIZE}px;
            height: ${DebugViewer.SIZE}px;
            border: 1px solid lime;
            image-rendering: pixelated;
            z-index: 9999;
            left: ${this.canvases.size * DebugViewer.SIZE}px;
            bottom: 0px;
        `
        document.body.appendChild(c)
        this.canvases.set(name, c)
    }
}
