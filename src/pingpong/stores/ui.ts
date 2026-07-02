import { defineStore } from 'pinia'
import { ref }         from 'vue'

export const useUiStore = defineStore('ui', () => {
    const orbitEnabled = ref(false)
    const dropRequest  = ref(0)   // increment to signal ThreeScene to drop an object

    function dropObject() { dropRequest.value++ }

    return { orbitEnabled, dropRequest, dropObject }
})
