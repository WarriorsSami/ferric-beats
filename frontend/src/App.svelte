<script>
    import { audioEngine } from "./lib/audio-engine.js";

    let playing = $state(false);
    let error = $state(null);
    let loading = $state(false);

    async function toggle() {
        error = null;
        loading = true;
        try {
            if (playing) {
                await audioEngine.stop();
                playing = false;
            } else {
                await audioEngine.start();
                playing = true;
            }
        } catch (e) {
            error = e.message ?? "Audio engine failed";
        } finally {
            loading = false;
        }
    }
</script>

<main>
    <h1>Ferric Beats</h1>
    <p>e2e architecture validation — 440 Hz sine wave</p>

    <button onclick={toggle} disabled={loading}>
        {#if loading}
            loading...
        {:else if playing}
            ■ stop
        {:else}
            ▶ play
        {/if}
    </button>

    {#if error}
        <p class="error">{error}</p>
    {/if}

    <footer>
        <code>
            Rust → wasm32 → AudioWorklet → Web Audio → DAC
        </code>
    </footer>
</main>

<style>
    main {
        font-family: monospace;
        max-width: 400px;
        margin: 4rem auto;
        display: flex;
        flex-direction: column;
        gap: 1.5rem;
        align-items: center;
    }

    button {
        padding: 0.75rem 2rem;
        font-family: monospace;
        font-size: 1rem;
        cursor: pointer;
        border: 1px solid #555;
        background: transparent;
        color: inherit;
        border-radius: 2px;
        min-width: 120px;
    }

    button:hover:not(:disabled) {
        border-color: #2ecc71;
        color: #2ecc71;
    }

    .error {
        color: #e74c3c;
        font-size: 0.85rem;
    }

    footer {
        margin-top: 2rem;
        font-size: 0.7rem;
        color: #555;
    }
</style>