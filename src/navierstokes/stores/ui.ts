import { defineStore } from 'pinia'
import { ref }         from 'vue'

export const useUiStore = defineStore('ns-ui', () => {
    const dropRequest  = ref(0)
    const orbitEnabled = ref(false)
    function dropObject() { dropRequest.value++ }
    return { dropRequest, orbitEnabled, dropObject }
})
