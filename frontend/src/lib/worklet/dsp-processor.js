/* global AudioWorkletProcessor, registerProcessor, sampleRate */

/**
 * Runs on the real-time audio thread.
 * Receives raw WASM bytes via MessagePort — no wasm-bindgen, pure FFI.
 */
class DspProcessor extends AudioWorkletProcessor {
    constructor() {
        super();
        this.wasm = null;
        this.outputBuf = null;
        this.ready = false;
        this.gain = 0.5;
        this._processCount = 0;

        this.port.onmessage = async (event) => {
            if (event.data.type === "load-wasm") {
                try {
                    await this._init(event.data.binary);
                } catch (err) {
                    console.error("[dsp-processor] init failed:", err);
                    this.port.postMessage({ type: "error", message: err.message });
                }
            } else if (event.data.type === "set-gain") {
                this.gain = event.data.value;
            }
        };
    }

    async _init(binary) {
        console.log("[dsp-processor] Instantiating WASM, binary size:", binary.byteLength);
        const { instance } = await WebAssembly.instantiate(binary);
        this.wasm = instance.exports;
        console.log("[dsp-processor] WASM exports:", Object.keys(this.wasm));

        // Create a Float32Array view into WASM linear memory at the output pointer
        const size = this.wasm.buffer_size();
        const ptr = this.wasm.get_output_ptr();
        console.log("[dsp-processor] buffer_size:", size, "output_ptr:", ptr);
        this.outputBuf = new Float32Array(this.wasm.memory.buffer, ptr, size);

        this.ready = true;
        this.port.postMessage({ type: "ready" });
        console.log("[dsp-processor] Ready");
    }

    process(_inputs, outputs) {
        if (!this.ready) return true;

        // Ask Rust to fill the buffer (sampleRate is an AudioWorklet global)
        this.wasm.process(sampleRate, this.gain);

        // Log first few calls to verify data
        if (this._processCount < 3) {
            console.log("[dsp-processor] process call", this._processCount,
                "first 4 samples:", Array.from(this.outputBuf.subarray(0, 4)),
                "outputs channels:", outputs[0]?.length);
            this._processCount++;
        }

        // Copy to Web Audio output (mono signal to both stereo channels)
        const output = outputs[0];
        for (const channel of output) {
            channel.set(this.outputBuf);
        }

        return true;
    }
}

registerProcessor("dsp-processor", DspProcessor);
