pub const BUFFER_SIZE: usize = 128;

/// Fills `output` with one buffer of a 440 Hz sine wave.
/// `phase` is accumulated across calls for continuity.
pub fn process_sine(output: &mut [f32; BUFFER_SIZE], sample_rate: f32, phase: &mut f32) {
    let frequency = 440.0_f32;
    let phase_inc = frequency / sample_rate;
    for i in 0..BUFFER_SIZE {
        output[i] = (*phase * 2.0 * std::f32::consts::PI).sin();
        *phase += phase_inc;
    }
    *phase %= 1.0;
}