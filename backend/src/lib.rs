//! Classification core for Clerkbox. HTTP and Postgres live in the binary;
//! everything the tests cover is in this crate and does not touch the network.

pub mod decide;
pub mod extract;
pub mod ingest;
pub mod jev;
pub mod records;
pub mod keywords;
pub mod rules;
pub mod security;
pub mod taxonomy;
