# ferric-beats task runner

# Default — list available commands
default:
    @just --list

# ── Bootstrap ────────────────────────────────────────────────────────────────

# Full bootstrap: scaffold frontend, install deps, build wasm, start dev server
bootstrap: _scaffold-frontend _install wasm
    @echo "✓ ferric-beats ready — run 'just dev' to start"

# Scaffold the Svelte+Vite project if frontend/ doesn't exist yet
_scaffold-frontend:
    #!/usr/bin/env bash
    if [ ! -f "frontend/package.json" ]; then
        echo "→ scaffolding Svelte+Vite frontend..."
        npm create vite@latest frontend -- --template svelte
    else
        echo "→ frontend already scaffolded, skipping"
    fi

# Install frontend npm dependencies
_install:
    cd frontend && npm install

# ── WASM ─────────────────────────────────────────────────────────────────────

# Build the WASM module from dsp-wasm
wasm:
    @echo "→ building WASM..."
    cargo build --target wasm32-unknown-unknown --release -p dsp-wasm
    @mkdir -p frontend/public/wasm
    cp target/wasm32-unknown-unknown/release/dsp_wasm.wasm frontend/public/wasm/
    @echo "✓ WASM built → frontend/public/wasm/dsp_wasm.wasm"

# ── Development ───────────────────────────────────────────────────────────────

# Build WASM and start the Vite dev server
dev: wasm
    cd frontend && npm run dev

# ── Build ─────────────────────────────────────────────────────────────────────

# Production build (WASM + frontend bundle)
build: wasm
    cd frontend && npm run build

# Preview the production build locally
preview:
    cd frontend && npm run preview

# ── Rust ──────────────────────────────────────────────────────────────────────

# Check the entire workspace compiles
check:
    cargo check

# Run dsp-core tests
test:
    cargo test -p dsp-core

# Run dsp-core tests with output (useful for debugging)
test-verbose:
    cargo test -p dsp-core -- --nocapture

# ── Housekeeping ──────────────────────────────────────────────────────────────

# Remove all build artifacts
clean:
    cargo clean
    rm -rf frontend/public/wasm
    rm -rf frontend/dist
    @echo "✓ cleaned"

# Remove everything including node_modules (full reset)
clean-all: clean
    rm -rf frontend/node_modules
    @echo "✓ full reset complete"