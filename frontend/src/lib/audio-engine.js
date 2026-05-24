export class AudioEngine {
    constructor() {
        this.ctx = null;
        this.workletNode = null;
        this.running = false;
    }

    setGain(value) {
        this.workletNode?.port.postMessage({ type: "set-gain", value });
    }

    async start() {
        if (this.running) return;

        // Must happen after a user gesture
        this.ctx = new AudioContext({ sampleRate: 48000 });
        console.log("[audio-engine] AudioContext state:", this.ctx.state);

        if (this.ctx.state === "suspended") {
            await this.ctx.resume();
            console.log("[audio-engine] AudioContext resumed:", this.ctx.state);
        }

        // Register the worklet processor script
        console.log("[audio-engine] Loading worklet module...");
        await this.ctx.audioWorklet.addModule(
            new URL("./worklet/dsp-processor.js", import.meta.url)
        );
        console.log("[audio-engine] Worklet module loaded");

        // Create the node
        this.workletNode = new AudioWorkletNode(this.ctx, "dsp-processor", {
            numberOfOutputs: 1,
            outputChannelCount: [2],
        });
        console.log("[audio-engine] AudioWorkletNode created");

        // Fetch the raw .wasm binary
        const response = await fetch("/wasm/dsp_wasm.wasm");
        console.log("[audio-engine] WASM fetch status:", response.status);
        const binary = await response.arrayBuffer();
        console.log("[audio-engine] WASM binary size:", binary.byteLength);

        // Send to worklet — transfer ownership (zero copy)
        await new Promise((resolve, reject) => {
            this.workletNode.port.onmessage = (e) => {
                console.log("[audio-engine] Message from worklet:", e.data);
                if (e.data.type === "ready") resolve();
                if (e.data.type === "error") reject(new Error(e.data.message));
            };
            this.workletNode.port.postMessage(
                { type: "load-wasm", binary },
                [binary]
            );
        });

        this.workletNode.connect(this.ctx.destination);
        this.running = true;
        console.log("[audio-engine] Connected and running");
    }

    async stop() {
        if (!this.running) return;
        this.workletNode?.disconnect();
        await this.ctx?.close();
        this.ctx = null;
        this.workletNode = null;
        this.running = false;
        console.log("[audio-engine] Stopped");
    }
}

export const audioEngine = new AudioEngine();
