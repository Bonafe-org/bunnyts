/// Sum of squares. Starts from +0.0: `Iterator::sum` starts from -0.0, which JavaScript can tell apart.
///
/// # Safety
/// `values` must point to `length` readable numbers.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn sum_squares(values: *const f64, length: usize) -> f64 {
    let values = unsafe { std::slice::from_raw_parts(values, length) };
    values.iter().fold(0.0, |total, x| total + x * x)
}
