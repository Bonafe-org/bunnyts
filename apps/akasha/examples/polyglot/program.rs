//! The same function as a program: one JSON request per line in, one JSON answer per line out.
//! It reads just the JSON this protocol sends, to do without a library.
use std::io::{self, BufRead, Write};
use std::time::Instant;

fn field<'a>(line: &'a str, name: &str) -> Option<&'a str> {
    let key = format!("\"{name}\":");
    Some(&line[line.find(&key)? + key.len()..])
}

fn answer(line: &str) -> Option<String> {
    let id: u64 = field(line, "id")?.split([',', '}']).next()?.parse().ok()?;
    let list = field(line, "args")?.strip_prefix("[[")?;
    let list = &list[..list.find(']')?];
    let values: Vec<f64> = list
        .split(',')
        .filter(|text| !text.is_empty())
        .map(|text| text.parse().ok())
        .collect::<Option<_>>()?;
    let started = Instant::now();
    let total = values.iter().fold(0.0, |total, x| total + x * x);
    let nanos = started.elapsed().as_nanos();
    Some(format!("{{\"id\":{id},\"ok\":true,\"value\":{total:?},\"computeNs\":{nanos}}}"))
}

fn main() -> io::Result<()> {
    let mut out = io::stdout().lock();
    for line in io::stdin().lock().lines() {
        let Some(reply) = answer(&line?) else {
            std::process::exit(2)
        };
        writeln!(out, "{reply}")?;
        out.flush()?;
    }
    Ok(())
}
