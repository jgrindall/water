<template>
    <div id="tray">
        <canvas ref="canvas"></canvas>
        <div id="ui">
            <label class="toggle">
                <input type="checkbox" v-model="ui.orbitEnabled" />
                Orbit camera
            </label>
            <button @click="ui.dropObject()">Drop object</button>
        </div>
    </div>
</template>

<script setup lang="ts">
import { ref, onMounted }      from 'vue'
import { NavierStokesScene }   from './NavierStokesScene'
import { useUiStore }          from './stores/ui'

const canvas = ref<HTMLCanvasElement>()
const ui     = useUiStore()

onMounted(async () => {
    if (canvas.value) {
        const scene = new NavierStokesScene(canvas.value, ui)
        await scene.initPhysics()
    }
})
</script>

<style scoped>
#tray {
    position: relative;
    width: 100vw;
    height: 100vh;
}
canvas {
    display: block;
    width: 100%;
    height: 100%;
}
#ui {
    position: absolute;
    bottom: 24px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: 12px;
    background: rgba(0,0,0,0.45);
    backdrop-filter: blur(6px);
    border-radius: 10px;
    padding: 10px 18px;
    color: #fff;
    font-family: sans-serif;
    font-size: 14px;
}
button {
    background: rgba(255,255,255,0.15);
    border: 1px solid rgba(255,255,255,0.3);
    color: #fff;
    border-radius: 6px;
    padding: 4px 14px;
    cursor: pointer;
    font-size: 14px;
}
button:hover { background: rgba(255,255,255,0.25); }
.toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    color: #fff;
    font-family: sans-serif;
    font-size: 14px;
}
</style>
