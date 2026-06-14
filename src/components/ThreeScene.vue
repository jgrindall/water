
<template>
    <div id="tray">
        <canvas id="canvas" ref="canvas"></canvas>
    </div>
</template>

<script setup lang="ts">

import {ref, onMounted} from 'vue'
import {ThreeScene} from './ThreeScene'

const canvas = ref<HTMLCanvasElement>()

onMounted(async () => {
    if (canvas.value) {
        const scene = new ThreeScene(canvas.value)
        await scene.initPhysics()
    }
})

</script>

<style>

</style>

