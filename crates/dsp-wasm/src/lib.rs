use dsp_core::{process_sine, BUFFER_SIZE};

static mut OUTPUT_BUF: [f32; BUFFER_SIZE] = [0.0f32; BUFFER_SIZE];
static mut PHASE: f32 = 0.0;

#[unsafe(no_mangle)]
pub extern "C" fn buffer_size() -> u32 {
    BUFFER_SIZE as u32
}

/// Returns a pointer to the output buffer in WASM linear memory.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn get_output_ptr() -> *const f32 {
    (&raw const OUTPUT_BUF).cast()
}

/// Fills the static output buffer with one block of 440 Hz sine, scaled by gain.
#[unsafe(no_mangle)]
pub extern "C" fn process(sample_rate: f32, gain: f32) {
    unsafe {
        let buf = &mut *(&raw mut OUTPUT_BUF);
        process_sine(buf, sample_rate, &mut *(&raw mut PHASE));
        for sample in buf.iter_mut() {
            *sample *= gain;
        }
    }
}
