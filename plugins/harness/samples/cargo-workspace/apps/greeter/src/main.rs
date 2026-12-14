fn main() {
    println!("{}", greeting::greet(&std::env::args().nth(1).unwrap_or_default()));
}
