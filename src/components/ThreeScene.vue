
<template>
    <div id="tray">
        <canvas id="canvas" ref="canvas"></canvas>
    </div>
</template>

<script setup lang="ts">

import {ref, onMounted} from 'vue'
import {ThreeScene} from './ThreeScene'

const canvas = ref<HTMLCanvasElement>()

onMounted(() => {
    if (canvas.value) {
        new ThreeScene(canvas.value)
    }
})

</script>

<style>


#tray{
    background-image:url('../assets/tray.png');
}

canvas{
    background-image:url('../assets/tray.png');
}

</style>

