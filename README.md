# Ferric Beats

A browser-based noise engine and minimalist DAW built with Rust (compiled to WebAssembly) and Svelte. Designed as a hands-on learning project for understanding WASM internals, real-time audio processing, and DSP fundamentals from first principles.

## Why

Most WASM tutorials stop at "hello world in the browser." Most audio tutorials stop at "here's a library that does it for you." Ferric Beats builds the entire pipeline from scratch — raw Rust DSP → manual WASM compilation → AudioWorklet real-time thread → Svelte UI — with no abstractions hiding the machinery.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     MAIN THREAD                             │
│                                                             │
│  Svelte UI                audio-engine.js                   │
│  ┌──────────────┐         ┌──────────────────────┐          │
│  │ Play/Stop    │────────▶│ AudioContext          │          │
│  │ Faders       │         │ AudioWorkletNode      │          │
│  │ Color select │         │ fetch() .wasm binary  │          │
│  │ Mute/Solo    │         └──────────┬───────────┘          │
│  │ Master gain  │                    │                      │
│  └──────────────┘                    │                      │
│                                      │ MessagePort          │
│                                      │ postMessage()        │
└──────────────────────────────────────┼──────────────────────┘
                                       │
                 ══════════════════════╪══════════════════════
                 thread boundary — only postMessage crosses
                 ══════════════════════╪══════════════════════
                                       │
┌──────────────────────────────────────┼──────────────────────┐
│                     AUDIO THREAD                            │
│                                      │                      │
│                    ┌─────────────────▼────────────────┐     │
│                    │ dsp-processor.js                 │     │
│                    │ AudioWorkletProcessor            │     │
│                    │                                  │     │
│                    │ • Receives .wasm binary via port │     │
│                    │ • WebAssembly.instantiate()      │     │
│                    │ • process() called 375×/sec      │     │
│                    │ • Reads WASM memory via pointer  │     │
│                    └─────────────────┬────────────────┘     │
│                                      │                      │
│                    ┌─────────────────▼────────────────┐     │
│                    │ dsp.wasm (Rust)                  │     │
│                    │                                  │     │
│                    │ • #[no_mangle] exports           │     │
│                    │ • Zero JS imports                │     │
│                    │ • Pre-allocated static buffers   │     │
│                    │ • No allocation in hot path      │     │
│                    └─────────────────┬────────────────┘     │
│                                      │                      │
└──────────────────────────────────────┼──────────────────────┘
                                       │
                                       ▼
                                   DAC → Speakers
```

## Key Design Decisions

### No wasm-bindgen on the audio thread

`wasm-bindgen` generates JS glue code that depends on `fetch()` and `TextDecoder`, neither of which exist in `AudioWorkletGlobalScope`. Instead of fighting the abstraction, Ferric Beats uses raw `#[no_mangle] extern "C"` exports and manual `WebAssembly.instantiate()` with zero imports. This is the correct production pattern for WASM in AudioWorklets.

### Pure Rust DSP core

`dsp-core` has zero dependencies and compiles identically to native (`cargo test`) and `wasm32-unknown-unknown`. All DSP logic — noise generators, mixing, soft clipping — lives here. It knows nothing about WASM, browsers, or JavaScript.

### Pre-allocated everything

The audio thread has a hard deadline of ~2.67ms per buffer (128 samples at 48kHz). No allocations, no locks, no I/O in the hot path. All buffers are statically allocated at compile time.

### Pointer-based zero-copy data transfer

The AudioWorklet reads samples directly from WASM linear memory via a `Float32Array` view at the pointer returned by `buffer_ptr()`. The only copy is from WASM memory into Web Audio's output buffer, which is unavoidable.

## Project Structure

```
ferric-beats/
├── Cargo.toml                        # Workspace root
├── Justfile                          # Task runner (just)
├── crates/
│   ├── dsp-core/                     # Pure Rust — noise generators, mixer, engine
│   │   ├── Cargo.toml                #   Zero dependencies
│   │   └── src/
│   │       ├── lib.rs                #   Public API + engine
│   │       └── bin/
│   │           └── preview.rs        #   WAV file generator for debugging
│   └── dsp-wasm/                     # WASM bridge — raw exports, no wasm-bindgen
│       ├── Cargo.toml                #   crate-type = ["cdylib"]
│       └── src/
│           └── lib.rs                #   #[no_mangle] exports
├── frontend/
│   ├── package.json
│   ├── index.html
│   ├── vite.config.js                # Svelte + cross-origin isolation headers
│   ├── svelte.config.js
│   ├── public/
│   │   └── wasm/                     # (generated) .wasm binary lives here
│   └── src/
│       ├── main.js
│       ├── App.svelte                # Root — transport controls + mixer
│       ├── components/
│       │   └── ChannelStrip.svelte   # Per-channel fader, color, mute
│       └── lib/
│           ├── audio-engine.js       # Main thread — AudioContext, WASM loading
│           ├── stores.js             # Svelte reactive state
│           └── worklet/
│               └── dsp-processor.js  # Audio thread — WASM instantiation + process()
└── README.md
```

## DSP Core

### Noise Generators

| Color | Algorithm | Spectral Shape | Character |
|-------|-----------|----------------|-----------|
| White | Independent random samples | Flat | Harsh, bright hiss |
| Blue | Differentiated white noise | +3 dB/octave | Airy, sizzling |
| Pink | Voss-McCartney (7 staggered sources) | -3 dB/octave | Natural, balanced |
| Brown | Leaky integrator | -6 dB/octave | Deep, warm rumble |

### Signal Chain

```
Per channel:
  Noise Generator → Gain → (additive mix into scratch buffer)

Master:
  Scratch Buffer → Master Gain → Soft Clip (tanh Padé) → Output
```

### Soft Clipping

A Padé approximant of `tanh` keeps output in (-1.0, 1.0) without harsh distortion:

```rust
fn soft_clip(x: f32) -> f32 {
    let x = x.clamp(-3.0, 3.0);
    x * (27.0 + x * x) / (27.0 + 9.0 * x * x)
}
```

Small signals pass through nearly unchanged. Loud signals are gently compressed. This prevents clipping when multiple channels sum to values exceeding ±1.0.

### PRNG

A xorshift64 generator provides deterministic, allocation-free random samples in [-1.0, 1.0]. Each channel uses a different seed for statistical independence. No external dependencies — 10 lines of code, compiles to WASM without any JS imports.

## Prerequisites

- [Rust](https://rustup.rs/) (stable) with `wasm32-unknown-unknown` target
- [Node.js](https://nodejs.org/) (v18+)
- [just](https://github.com/casey/just) (task runner)

```bash
rustup target add wasm32-unknown-unknown
cargo install just    # or: sudo apt install just
```

## Getting Started

```bash
# First time — scaffolds frontend, installs deps, builds WASM
just bootstrap

# Day-to-day development
just dev              # builds WASM + starts Vite dev server
just test             # runs dsp-core unit tests
just check            # cargo check across workspace
```

Open `http://localhost:5173`, click play, hear noise, drag faders.

## Available Commands

```bash
just              # list all commands
just bootstrap    # full first-time setup
just dev          # build WASM + start dev server
just wasm         # build WASM only
just build        # production build (WASM + frontend bundle)
just preview      # preview the production build locally
just test         # run dsp-core unit tests
just test-verbose # run tests with output
just check        # cargo check across workspace
just clean        # remove build artifacts
just clean-all    # full reset including node_modules
```

## Debugging Without a Browser

Generate a WAV file directly from the DSP core — no WASM, no frontend, no AudioWorklet:

```bash
cargo run -p dsp-core --bin preview
aplay preview.wav     # Linux (ALSA)
afplay preview.wav    # macOS
# or open preview.wav in Audacity for waveform + spectrum analysis
```

## Threading Model

```
Main Thread (Svelte)          Audio Thread (Worklet)        Hardware
┌───────────────────┐         ┌──────────────────────┐      ┌─────────┐
│ UI rendering      │         │ process() called     │      │ DAC     │
│ User events       │ ──msg─▶ │ every 2.67ms         │ ───▶ │ Speaker │
│ File I/O          │         │ Calls WASM/Rust      │      │         │
└───────────────────┘         └──────────────────────┘      └─────────┘
     Can be slow                  MUST be fast                Fixed rate
     Can allocate                 NO allocation
     Can block                    NO blocking
```

Communication between threads uses `MessagePort.postMessage()` — asynchronous, non-blocking, one-buffer latency (~2.67ms, imperceptible).

## WASM Loading Pattern

Standard `wasm-pack --target bundler` generates glue code that uses `TextDecoder` and `fetch()`, which are unavailable in `AudioWorkletGlobalScope`. This project compiles with `cargo build --target wasm32-unknown-unknown` and uses raw `#[no_mangle]` exports, so the worklet instantiates WASM manually via `WebAssembly.instantiate()` with zero imports.

```
Rust source (.rs)
    │
    ▼  rustc + wasm32-unknown-unknown
WASM binary (.wasm) — zero JS import dependencies
    │
    ▼  copied to frontend/public/wasm/
Static file served by Vite
    │
    ▼  fetched as ArrayBuffer by main thread
Sent to worklet via postMessage (transferable, zero copy)
    │
    ▼  WebAssembly.instantiate(binary) — no imports needed
Live WASM instance on the audio thread
```

## Cross-Origin Isolation

`SharedArrayBuffer` (used for future phases) requires specific HTTP headers. The Vite config includes a middleware plugin that sets:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

## Roadmap

| Phase | Feature | Status |
|-------|---------|--------|
| 0 | WASM pipeline validation (sine wave) | ✅ |
| 1 | Noise engine (white, blue, pink, brown) + mixer UI | 🔧 In progress |
| 2 | Oscillators (sine, saw, square, triangle) | ⬜ |
| 3 | Filters (biquad: low-pass, high-pass, band-pass) | ⬜ |
| 4 | Effects chain (delay, reverb, compressor) | ⬜ |
| 5 | Envelopes (ADSR) + LFO modulation | ⬜ |
| 6 | Sample playback + waveform display | ⬜ |
| 7 | Timeline + arrangement | ⬜ |
| 8 | Recording (microphone input) | ⬜ |
| 9 | Project save/load | ⬜ |

## Use Cases

Even at Phase 1, Ferric Beats is a functional noise machine suitable for:

- **Sleep and focus** — pink + brown noise blends mask distracting sounds
- **Sound design** — mixing noise colors creates ambient textures (wind, rain, machinery)
- **Audio testing** — pink noise is the standard signal for measuring speaker frequency response
- **Tinnitus relief** — tunable noise color blends matched to individual needs
- **Learning** — every layer of the WASM + Web Audio + DSP stack is exposed and inspectable

## References

### WASM & Rust
- [The Rust and WebAssembly Book](https://rustwasm.github.io/docs/book/)
- [MDN: AudioWorkletProcessor](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor)
- [Enter AudioWorklet](https://developer.chrome.com/blog/audio-worklet) — by Hongchan Choi (Chrome team)

### DSP
- [The Scientist and Engineer's Guide to DSP](https://www.dspguide.com/) — Steven W. Smith (free)
- [Audio EQ Cookbook](https://www.w3.org/2011/audio/audio-eq-cookbook.html) — Robert Bristow-Johnson
- [awesome-audio-dsp](https://codeberg.org/BillyDM/awesome-audio-dsp) — curated resource list

### Audio Programming
- [audiodev.blog](https://audiodev.blog/newbie-resources/) — getting started guide
- [The Audio Programmer](https://www.youtube.com/@TheAudioProgrammer) — YouTube tutorials
- [WolfSound](https://www.youtube.com/@WolfSoundAudio) — DSP explainers

## License

MIT