import { defineConfig } from 'vite'

// Three.js in its own file: the game code changes often, the engine rarely, so browsers keep it cached.
export default defineConfig({
  build: {
    chunkSizeWarningLimit: 750, // the Three.js chunk alone is about 700 KB; warn if anything grows past it
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }],
        },
      },
    },
  },
})
