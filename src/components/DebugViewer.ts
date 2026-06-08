import * as THREE from 'three'

export class DebugViewer {
    private canvases: Map<string, HTMLCanvasElement> = new Map()

    private static SIZE = 256

    public add(name: string, renderTarget: THREE.WebGLRenderTarget, renderer: THREE.WebGLRenderer) {
        // Create or reuse a canvas for this name
        if (!this.canvases.has(name)) {
            this.addCanvas(name, renderTarget.width, renderTarget.height)
        }

        const canvas = this.canvases.get(name)!
        const buf = new Uint8Array(renderTarget.width * renderTarget.height * 4)

        renderer.readRenderTargetPixels(renderTarget, 0, 0, renderTarget.width, renderTarget.height, buf)

        // WebGL origin is bottom-left, canvas is top-left — flip Y
        const ctx  = canvas.getContext('2d')!
        const img  = ctx.createImageData(renderTarget.width, renderTarget.height)

        for (let y = 0; y < renderTarget.height; y++) {
            for (let x = 0; x < renderTarget.width; x++) {
                const src = ((renderTarget.height - 1 - y) * renderTarget.width + x) * 4
                const dst = (y * renderTarget.width + x) * 4
                img.data[dst]     = buf[src]
                img.data[dst + 1] = buf[src + 1]
                img.data[dst + 2] = buf[src + 2]
                img.data[dst + 3] = 255
            }
        }

        ctx.putImageData(img, 0, 0)
        const fontSize = 100;
        ctx.font = `bold ${fontSize}px sans-serif`
        ctx.fillStyle = 'red'
        ctx.fillText(name, 0, 0 + fontSize)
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
        `
        c.title = name

        // Stack them left to right
        const offset = this.canvases.size * 170
        c.style.left   = `${offset}px`
        c.style.bottom = '0px'

        document.body.appendChild(c)
        this.canvases.set(name, c)
    }
}