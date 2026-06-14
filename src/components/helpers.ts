import * as THREE from 'three'

// 16-bit float RT — used for the ping-pong sim buffers (height values need precision).
export function getBufferTexture(width: number, height: number): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(width, height, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format:    THREE.RGBAFormat,
        type:      THREE.HalfFloatType,
    })
}

// Standard 8-bit RGBA RT — used for colour passes (refraction, foam mask).
export function getRenderTarget(width: number, height: number): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(width, height, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
    })
}
