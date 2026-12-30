//! Lightweight PS5 Remote Play control module:
//! - UDP 9302 DDP discovery (SRCH) & wakeup (WAKEUP)
//! - TCP 9295 registration (/sie/ps5/rp/sess/rgst) to obtain `rp_regist_key`
//! - Zero libchiaki / OpenSSL / Opus dependency (stays pure GPLv3 compatible)
//!
//! To enable in `Cargo.toml` when building on Windows:
//!   aes = "0.8"
//!   cfb-mode = "0.8"
//!   sha2 = "0.10"
//!   hmac = "0.12"
//!   base64 = "0.22"
//!   getrandom = "0.2"
//!   # Optional (Windows chiaki-ng registry import):
//!   # winreg = "0.52"
//!
//! Run unit tests with: `cargo test ps_wake`

use aes::cipher::{AsyncStreamCipher, KeyIvInit};
use aes::Aes128;
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use std::collections::BTreeMap;
use std::io::{Read, Write};
use std::net::{IpAddr, SocketAddr, TcpStream, UdpSocket};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const PS5_DDP_PORT: u16 = 9302;
pub const PS5_DDP_VERSION: &str = "00030010";
pub const PS4_DDP_PORT: u16 = 987;
pub const PS4_DDP_VERSION: &str = "00020020";
pub const REGIST_PORT: u16 = 9295;

const CLIENT_TYPE_MODERN: &str =
    "dabfa2ec873de5839bee8d3f4c0239c4282c07c25c6077a2931afcf0adc0d34f";

const PS5_KEYS_0: [u8; 512] = [
    0x24, 0xd8, 0xc2, 0x69, 0x4c, 0x67, 0x78, 0x71, 0xee, 0x31, 0xbd, 0x2b, 0x83, 0xb2, 0x1d, 0x61,
    0xc9, 0xa7, 0x8e, 0xed, 0x9a, 0xd3, 0x6a, 0x6b, 0x5c, 0xc8, 0x35, 0x79, 0xa7, 0x24, 0xe2, 0x17,
    0x06, 0x60, 0x2e, 0xdf, 0xf4, 0xdb, 0x27, 0x10, 0x55, 0xd9, 0xea, 0x16, 0x4e, 0x90, 0x0c, 0xbf,
    0x40, 0x6f, 0x54, 0xa5, 0x31, 0x70, 0x2d, 0x5d, 0x1e, 0x27, 0xdf, 0x37, 0x40, 0xba, 0x9d, 0x5d,
    0xff, 0xe1, 0x05, 0x70, 0x80, 0xd4, 0xb7, 0xc2, 0x96, 0x7f, 0x2f, 0x42, 0xeb, 0x5a, 0x08, 0xde,
    0xc1, 0xb5, 0x52, 0x15, 0xf6, 0xb5, 0xf2, 0xd9, 0x69, 0xa5, 0xc7, 0xc4, 0x7f, 0x46, 0x64, 0xa4,
    0xfd, 0x46, 0x98, 0xa7, 0xe1, 0x2a, 0x8e, 0x6f, 0xaf, 0x65, 0x42, 0x28, 0xb9, 0xc2, 0x6f, 0x3e,
    0xe3, 0xe4, 0x4e, 0xe4, 0x5b, 0x9d, 0x60, 0x10, 0xb8, 0x5a, 0xb0, 0x7d, 0x04, 0x0c, 0x4c, 0x24,
    0x78, 0xbd, 0xb8, 0xba, 0xdb, 0x8f, 0xe3, 0xa0, 0x75, 0x6d, 0x28, 0xc2, 0x33, 0x5b, 0x32, 0x83,
    0xdd, 0x51, 0xb0, 0xa5, 0x8d, 0x09, 0x66, 0xe4, 0x5c, 0xb8, 0x70, 0x0b, 0xe6, 0x82, 0x14, 0xb6,
    0xd2, 0xb0, 0xc2, 0xe0, 0x55, 0xf3, 0x84, 0xad, 0x9d, 0x3a, 0xf8, 0x77, 0xf5, 0x9d, 0x9a, 0xa9,
    0x7d, 0xf1, 0x45, 0x1b, 0x9b, 0x55, 0x25, 0xd8, 0xc1, 0xff, 0x03, 0xa5, 0x48, 0x0b, 0x1b, 0x19,
    0x0c, 0xbd, 0xe0, 0xcd, 0x48, 0xf3, 0x2c, 0x99, 0x19, 0xd6, 0xb8, 0xbb, 0xd6, 0x35, 0x43, 0x6f,
    0x71, 0xe3, 0xef, 0x3e, 0x97, 0xb8, 0xe9, 0x40, 0xa8, 0x47, 0xe0, 0xe0, 0x01, 0x16, 0x9d, 0xa7,
    0xe5, 0x94, 0x4b, 0x1d, 0xd2, 0x80, 0xa2, 0x7f, 0xf2, 0x98, 0x10, 0x38, 0x0d, 0xb8, 0x56, 0xc3,
    0x7a, 0x4b, 0x4c, 0x85, 0xec, 0x2f, 0x23, 0x89, 0xaf, 0xd5, 0xba, 0x9a, 0xad, 0xb0, 0x61, 0x9c,
    0x51, 0xb4, 0x6d, 0x02, 0x49, 0x26, 0xa4, 0x34, 0x84, 0x20, 0x35, 0x30, 0x23, 0x0a, 0x47, 0x14,
    0x32, 0x1a, 0x96, 0x0e, 0xe8, 0x0f, 0x96, 0x96, 0xd4, 0xba, 0x68, 0x3a, 0x67, 0x15, 0x74, 0xe0,
    0xd6, 0x60, 0x4c, 0x68, 0x50, 0x73, 0x14, 0x2f, 0x11, 0x59, 0xac, 0xc8, 0x32, 0xd1, 0xdb, 0x4c,
    0x8a, 0x94, 0x75, 0x33, 0x61, 0xd1, 0xd4, 0xfd, 0xaa, 0x6a, 0x61, 0x68, 0xd8, 0xae, 0x31, 0x4f,
    0xb8, 0x07, 0x7b, 0x27, 0x0f, 0xf9, 0x0b, 0xb0, 0xc2, 0x64, 0xb3, 0x72, 0xea, 0x8b, 0x87, 0x40,
    0x09, 0xb4, 0x82, 0xb4, 0xad, 0x76, 0xf9, 0x36, 0x05, 0x60, 0x89, 0xc8, 0x20, 0xeb, 0xa5, 0xf1,
    0x51, 0x0b, 0x27, 0xa7, 0xf0, 0x76, 0x84, 0x96, 0xeb, 0xb1, 0x2e, 0xc2, 0x85, 0x28, 0xbc, 0x48,
    0x34, 0xd4, 0x01, 0x8d, 0x5b, 0x25, 0x54, 0xe0, 0xc4, 0x4f, 0xa0, 0xfa, 0x99, 0x8d, 0x6d, 0x7a,
    0x64, 0xb1, 0xa9, 0x5d, 0xa4, 0xf9, 0xf5, 0x22, 0xeb, 0x9a, 0xf4, 0xa8, 0x7a, 0x78, 0x4b, 0x7f,
    0xe2, 0x8b, 0x04, 0x50, 0x43, 0x7d, 0x26, 0x2d, 0x19, 0x98, 0x38, 0x6a, 0x4f, 0x2d, 0x30, 0x15,
    0x2e, 0x4f, 0xcd, 0xb9, 0xce, 0x9e, 0x8d, 0x12, 0xc9, 0xfe, 0x33, 0x8b, 0x84, 0xce, 0x5b, 0x40,
    0xe3, 0x7f, 0x72, 0x6d, 0x6c, 0x8a, 0x6a, 0x9e, 0x54, 0xf1, 0xe3, 0x64, 0x5d, 0x6e, 0x7f, 0xac,
    0x1a, 0xe7, 0xf7, 0xfa, 0x00, 0x22, 0xed, 0x2b, 0x23, 0xfa, 0x58, 0xc5, 0xeb, 0x44, 0x92, 0x5d,
    0xcc, 0xaa, 0x82, 0x9f, 0x23, 0xfb, 0xa6, 0xc9, 0x65, 0x2a, 0xe0, 0x79, 0x12, 0x65, 0x2c, 0x34,
    0xc5, 0x23, 0x16, 0xc9, 0xcc, 0x05, 0x30, 0xf3, 0x96, 0x0b, 0x90, 0x67, 0x1a, 0xa7, 0x69, 0x4c,
    0x3e, 0x43, 0x24, 0x9d, 0x4e, 0x68, 0xbd, 0x8b, 0x75, 0x6e, 0x9d, 0x07, 0x6f, 0x1a, 0x6a, 0xba,
];

const PS5_KEYS_1: [u8; 512] = [
    0x79, 0x4d, 0x78, 0x30, 0xfe, 0x10, 0x52, 0x4c, 0xa8, 0x90, 0x5b, 0x9a, 0x7e, 0x5f, 0xd3, 0xe1,
    0x13, 0xe0, 0xf1, 0x0f, 0xa3, 0xe7, 0xbb, 0x45, 0x7f, 0xdc, 0x8e, 0xd5, 0xf1, 0x04, 0x5c, 0x78,
    0x51, 0xef, 0xf8, 0x65, 0x59, 0x03, 0x39, 0x84, 0x37, 0xae, 0x59, 0xdf, 0x23, 0xb6, 0x60, 0x34,
    0xe6, 0x4b, 0xe2, 0xf5, 0x4c, 0x13, 0xc6, 0xda, 0xf9, 0xfd, 0xb3, 0x65, 0x84, 0xd6, 0x45, 0xec,
    0x2c, 0x00, 0xf2, 0xed, 0xdc, 0xcb, 0x93, 0x6e, 0x61, 0x46, 0xe5, 0xd6, 0x01, 0x94, 0xee, 0x78,
    0x85, 0x0e, 0x68, 0x5e, 0xb5, 0x5b, 0xcd, 0xd3, 0x63, 0x41, 0xfc, 0x81, 0x43, 0x1c, 0x6f, 0x7c,
    0xba, 0xe8, 0xbd, 0x86, 0x31, 0xd5, 0x70, 0x7f, 0xb5, 0x4a, 0x90, 0x3e, 0x84, 0xe1, 0x71, 0xe0,
    0x02, 0x99, 0xf4, 0x71, 0xe7, 0x02, 0xed, 0x36, 0xaf, 0xde, 0x56, 0xc2, 0x90, 0xe0, 0xae, 0xc2,
    0xf9, 0xaf, 0x53, 0xc6, 0xd8, 0x62, 0x16, 0x32, 0x27, 0xfb, 0x6e, 0x9b, 0x48, 0xc6, 0xea, 0xff,
    0x6f, 0x78, 0x02, 0x22, 0x98, 0x2c, 0x1f, 0xbf, 0xb0, 0x8e, 0xa9, 0x39, 0xbc, 0xdf, 0x17, 0xde,
    0xd7, 0x0e, 0xe1, 0x7a, 0x01, 0x0e, 0xc3, 0x87, 0xfc, 0xaa, 0xe4, 0x6b, 0x0f, 0x5b, 0x0a, 0xf1,
    0x18, 0x19, 0x8a, 0xe5, 0x2c, 0x36, 0x9b, 0x40, 0x30, 0x99, 0x24, 0x94, 0x48, 0xd7, 0x47, 0xb2,
    0xaf, 0x6b, 0x8c, 0x40, 0x9e, 0x4d, 0x6d, 0x34, 0x07, 0xc1, 0x26, 0x2f, 0xbb, 0x14, 0xf7, 0xbc,
    0x36, 0x52, 0xbd, 0x84, 0xfe, 0x4a, 0x9a, 0xf4, 0x8a, 0xdb, 0x34, 0x89, 0xaa, 0xf1, 0x0d, 0x94,
    0x0b, 0x92, 0xf4, 0x1c, 0xe4, 0x6c, 0x79, 0x2d, 0x6e, 0xc0, 0x19, 0x0a, 0xd5, 0x55, 0x94, 0x14,
    0x05, 0x13, 0xc2, 0x62, 0x23, 0xb3, 0xd4, 0x26, 0xc4, 0x44, 0x56, 0x7a, 0xcd, 0x1c, 0xea, 0xd4,
    0x74, 0xb9, 0x36, 0x40, 0x9f, 0x08, 0xfb, 0x49, 0x62, 0x05, 0x92, 0x98, 0xad, 0x1d, 0x9f, 0x8a,
    0x76, 0x8b, 0xd4, 0x0f, 0x21, 0x40, 0x76, 0xb6, 0x16, 0x91, 0x45, 0x93, 0x66, 0xcc, 0x12, 0xea,
    0x4d, 0xf4, 0x09, 0xe2, 0xac, 0x33, 0xd0, 0x6f, 0x43, 0x51, 0x07, 0x3e, 0xd7, 0x95, 0x2c, 0x1e,
    0x1f, 0x0c, 0x24, 0xb3, 0x0e, 0x3a, 0xef, 0x95, 0xf5, 0xeb, 0x77, 0xdd, 0x20, 0xf2, 0x35, 0x98,
    0xf2, 0xae, 0xa9, 0x66, 0xe6, 0x13, 0xef, 0x5d, 0x3a, 0x2d, 0x66, 0xed, 0xe2, 0x1e, 0xe9, 0x32,
    0x4a, 0x40, 0xbf, 0x37, 0xc6, 0x70, 0x29, 0xd9, 0x8c, 0xa1, 0x61, 0x4a, 0x29, 0x3d, 0xc7, 0x55,
    0x9c, 0x94, 0x9e, 0xc9, 0x11, 0x45, 0x10, 0x28, 0xa7, 0x27, 0xd1, 0xd3, 0xd0, 0x84, 0x79, 0xc7,
    0xa9, 0xb0, 0xf6, 0xaf, 0x45, 0x8c, 0x3c, 0xd4, 0xdf, 0x3b, 0xf7, 0x0d, 0xa2, 0x4f, 0x13, 0x97,
    0x78, 0x27, 0xf0, 0x48, 0xc0, 0xa5, 0xab, 0x83, 0x01, 0x05, 0xd0, 0x12, 0xd7, 0x1e, 0x12, 0x3a,
    0x4e, 0x98, 0x77, 0xae, 0xba, 0xb1, 0x4e, 0xb5, 0x3b, 0x59, 0xca, 0x6d, 0xa5, 0x11, 0x80, 0x91,
    0x9c, 0x07, 0x69, 0x59, 0x5a, 0x53, 0x70, 0x7c, 0x95, 0x97, 0x11, 0x6d, 0x66, 0x8d, 0xa3, 0xbd,
    0xbb, 0x2d, 0xb0, 0xbf, 0x9b, 0x10, 0xcb, 0xc7, 0x0f, 0x5b, 0x7e, 0x67, 0xe2, 0xb0, 0x4b, 0xba,
    0x10, 0x12, 0xb9, 0xbc, 0x97, 0xfd, 0x48, 0xe4, 0x8a, 0xc1, 0x0f, 0xa1, 0x30, 0x9d, 0x56, 0x20,
    0x24, 0x1a, 0x7d, 0x5b, 0xa0, 0xb4, 0xbe, 0x9d, 0x38, 0x4f, 0xb4, 0x56, 0xa8, 0x4d, 0x13, 0x7c,
    0x44, 0xe8, 0x84, 0x97, 0xeb, 0x78, 0x2c, 0x52, 0x85, 0xe4, 0xa2, 0xf6, 0xf3, 0xd9, 0x71, 0x9e,
    0xee, 0xb8, 0x11, 0x47, 0xfb, 0xa9, 0x1b, 0xc7, 0x40, 0xc6, 0xe1, 0x19, 0x6d, 0x50, 0xa1, 0x2a,
];

const HMAC_KEY_PS5: [u8; 16] = [
    0x46, 0x46, 0x87, 0xb3, 0x49, 0xca, 0x8c, 0xe8, 0x59, 0xc5, 0x27, 0x0f, 0x5d, 0x7a, 0x69, 0xd6,
];

const PS5_AUTH_KEYS_A: [u8; 512] = [
    0x7f, 0xae, 0x83, 0x20, 0x47, 0x39, 0xb6, 0x5b, 0x23, 0x9b, 0x5c, 0xa5, 0x37, 0xc4, 0xdf, 0x59,
    0x2a, 0xb3, 0xfd, 0xb2, 0x32, 0x86, 0x3c, 0xe7, 0x1a, 0x96, 0x14, 0x9d, 0xb1, 0xd9, 0x90, 0x72,
    0x88, 0xac, 0xe4, 0x14, 0x77, 0x23, 0x04, 0x9e, 0x30, 0xec, 0x3f, 0x27, 0xe7, 0xc2, 0xb1, 0x76,
    0xa1, 0xee, 0x5d, 0xea, 0xc0, 0xb9, 0x68, 0xee, 0xa2, 0x61, 0xb9, 0xb4, 0x69, 0x12, 0x09, 0x90,
    0xff, 0x23, 0xbb, 0x18, 0x93, 0x56, 0xff, 0x48, 0xd8, 0xd3, 0x71, 0xa1, 0xc3, 0x61, 0x30, 0x83,
    0x54, 0x05, 0x6b, 0x8d, 0x42, 0x56, 0x04, 0x01, 0xd8, 0x0b, 0xe7, 0x83, 0x0a, 0x66, 0xb2, 0x94,
    0x52, 0x17, 0x28, 0x5c, 0xe5, 0x10, 0xc7, 0x77, 0x03, 0xba, 0x51, 0x89, 0x73, 0x6a, 0x28, 0x68,
    0xb1, 0x67, 0x78, 0x79, 0x4c, 0x6e, 0xb1, 0x97, 0xb3, 0xb7, 0x7f, 0x54, 0xa7, 0x02, 0x55, 0x35,
    0xe7, 0x56, 0x6b, 0xc3, 0x3c, 0xee, 0x89, 0x31, 0xd5, 0xf1, 0x23, 0x5c, 0xec, 0x45, 0x3c, 0x55,
    0x33, 0x17, 0x20, 0xa0, 0x76, 0x17, 0x23, 0x3f, 0x76, 0xac, 0xb4, 0xcc, 0x07, 0x5a, 0x62, 0x22,
    0x58, 0x96, 0x15, 0xc9, 0xf8, 0x19, 0x7b, 0xa0, 0x07, 0xb3, 0x01, 0xc8, 0xfc, 0xe0, 0xb6, 0xf4,
    0x30, 0xb6, 0x68, 0x87, 0x50, 0x06, 0x98, 0x54, 0x51, 0x2b, 0x2e, 0x57, 0x15, 0x01, 0x1f, 0x85,
    0xba, 0xfa, 0x39, 0xec, 0xcf, 0xe8, 0x12, 0x88, 0x30, 0x83, 0xa6, 0x2a, 0xd2, 0x08, 0xd5, 0xae,
    0xfb, 0x2f, 0x13, 0x83, 0xce, 0x0a, 0x24, 0xcb, 0x42, 0x7a, 0xa6, 0x26, 0x6d, 0x52, 0xd6, 0x9b,
    0xab, 0xca, 0x48, 0x53, 0x9e, 0x31, 0x05, 0x5d, 0x50, 0x78, 0xe5, 0x0d, 0x2d, 0x87, 0x7c, 0x83,
    0x3f, 0xbc, 0x19, 0xae, 0x90, 0x1b, 0xce, 0x02, 0x1d, 0x75, 0xd3, 0xd1, 0x6f, 0xd1, 0xc2, 0xf0,
    0x48, 0xf0, 0xb3, 0x37, 0x05, 0x4d, 0xbe, 0x69, 0x27, 0xda, 0x04, 0xc2, 0x33, 0xa3, 0x45, 0xb1,
    0x71, 0x71, 0xe0, 0xf3, 0xcc, 0x8b, 0xa6, 0x18, 0x88, 0x6d, 0x1e, 0x2f, 0x3c, 0x6b, 0x69, 0x89,
    0xe6, 0xc5, 0xf9, 0x00, 0xca, 0x32, 0x9f, 0x20, 0x87, 0xd7, 0xea, 0x15, 0x18, 0xbb, 0xe0, 0x24,
    0x45, 0x0c, 0xe7, 0xc2, 0x1a, 0xbc, 0xcc, 0xff, 0x6d, 0x3f, 0x15, 0x57, 0x94, 0x1c, 0xa2, 0x25,
    0x61, 0xa2, 0xb1, 0xef, 0x31, 0xa8, 0xa9, 0x02, 0x1a, 0xa2, 0x89, 0xf8, 0xec, 0xee, 0x97, 0xf6,
    0x9d, 0x95, 0xf3, 0xc7, 0x5d, 0xcb, 0x12, 0x08, 0x2c, 0x49, 0xe1, 0xd5, 0x93, 0x67, 0x52, 0xa3,
    0x9e, 0xe5, 0x44, 0x62, 0xee, 0xeb, 0xbe, 0xa4, 0x9a, 0x95, 0x3d, 0xb3, 0x69, 0x3f, 0xda, 0x9a,
    0xf3, 0xe2, 0x0b, 0x72, 0x55, 0x13, 0x8b, 0x97, 0x12, 0x58, 0xf4, 0x4a, 0x52, 0x36, 0xc6, 0x42,
    0x6c, 0x78, 0xc9, 0x8b, 0x44, 0xbc, 0x85, 0x80, 0x93, 0xba, 0x6c, 0xe3, 0xd2, 0x39, 0x95, 0xc6,
    0x58, 0x14, 0xc5, 0xa2, 0xd9, 0xef, 0x2d, 0x9d, 0x97, 0xf7, 0xec, 0x55, 0xf7, 0x2e, 0x4c, 0x0f,
    0xe8, 0xb8, 0x34, 0x86, 0x45, 0xfc, 0xf4, 0x61, 0x93, 0x4a, 0x7f, 0x2c, 0x3f, 0xeb, 0xd1, 0xce,
    0xc3, 0xd2, 0x1c, 0xc1, 0x0e, 0x4a, 0x44, 0xf7, 0x74, 0xce, 0x00, 0x69, 0x43, 0x99, 0xbd, 0xb7,
    0x7d, 0x2b, 0x99, 0xce, 0x22, 0x3b, 0x2d, 0xc9, 0x6f, 0x4d, 0x38, 0x87, 0x45, 0x20, 0xc5, 0x67,
    0x11, 0x13, 0xe6, 0xe7, 0x86, 0x68, 0x92, 0x93, 0x0a, 0x71, 0xa5, 0x5b, 0x95, 0x01, 0xae, 0x09,
    0x17, 0xd5, 0xd7, 0x2f, 0x9e, 0x56, 0x86, 0xd1, 0x98, 0x9c, 0x24, 0xa2, 0x82, 0x84, 0xad, 0xee,
    0x07, 0xfa, 0xcf, 0xea, 0x1b, 0xe7, 0x6d, 0xc1, 0xf3, 0x8a, 0x0b, 0x21, 0x4e, 0x66, 0x47, 0xa4,
];

const PS5_AUTH_KEYS_B: [u8; 512] = [
    0xe1, 0x34, 0x17, 0x1d, 0xf5, 0x17, 0xda, 0xe1, 0x1b, 0xe6, 0x0c, 0x73, 0x35, 0xd4, 0x6b, 0x42,
    0xf4, 0xb6, 0x93, 0x72, 0xae, 0x46, 0x40, 0x5d, 0x26, 0x30, 0x98, 0xf8, 0xc7, 0xbe, 0xb7, 0x2c,
    0xcf, 0x79, 0x70, 0x90, 0xc5, 0x7a, 0xf3, 0xb1, 0x3d, 0x59, 0x08, 0x59, 0xe1, 0x41, 0xae, 0x65,
    0x1d, 0x37, 0xb5, 0xa7, 0x8b, 0x19, 0x8a, 0x50, 0x50, 0x2d, 0xa9, 0x89, 0x4e, 0x6e, 0x7d, 0xbf,
    0x29, 0x89, 0xb6, 0x11, 0x32, 0xdb, 0x0d, 0x75, 0x58, 0xe2, 0x9a, 0x1a, 0x1b, 0x08, 0x66, 0x2a,
    0x30, 0x9b, 0x97, 0xbe, 0x9f, 0x0c, 0x1e, 0x4e, 0xff, 0x3a, 0xe2, 0x06, 0x15, 0xba, 0x57, 0x9d,
    0x49, 0x42, 0xdb, 0x52, 0x4b, 0xbb, 0xd9, 0x63, 0x8f, 0x6d, 0x9d, 0x3b, 0xd7, 0xe3, 0x49, 0xbc,
    0xdc, 0x76, 0xac, 0x59, 0xe6, 0xe3, 0x56, 0x81, 0x1d, 0x29, 0xf9, 0x65, 0x48, 0xc3, 0x70, 0x50,
    0xd4, 0x88, 0xbf, 0x3a, 0x7e, 0x00, 0x22, 0xb2, 0x8a, 0x80, 0xfe, 0xf9, 0x75, 0x1a, 0xd1, 0xcc,
    0x19, 0x07, 0x60, 0x62, 0xdc, 0x4b, 0x99, 0x64, 0x95, 0xea, 0xf6, 0xcc, 0xfc, 0x97, 0xe5, 0x7f,
    0xeb, 0xfc, 0xda, 0xf3, 0x42, 0x3a, 0x43, 0xb0, 0xd2, 0x24, 0xfe, 0x04, 0xd1, 0x31, 0x47, 0x77,
    0x55, 0xbc, 0x0a, 0x75, 0x90, 0x82, 0xa2, 0x18, 0x2f, 0x12, 0x26, 0x31, 0x92, 0xeb, 0x47, 0x38,
    0x6e, 0x45, 0xe0, 0x99, 0x83, 0x80, 0x74, 0x02, 0xe3, 0x04, 0xe6, 0x7a, 0x64, 0xc9, 0x08, 0x8a,
    0xf0, 0x99, 0x34, 0x26, 0xa2, 0xa5, 0xc8, 0x15, 0xe9, 0x91, 0x6f, 0xd7, 0xc1, 0xc7, 0xe6, 0xc5,
    0x5d, 0x2c, 0x6b, 0x55, 0xbb, 0x5b, 0x44, 0xd1, 0xf8, 0x36, 0x9b, 0x81, 0x19, 0x3a, 0x47, 0x18,
    0xd7, 0xae, 0xf2, 0xb8, 0xb1, 0xc1, 0xb7, 0xd6, 0xe8, 0x9f, 0x6a, 0x68, 0x31, 0x7d, 0xbe, 0xf3,
    0x9f, 0xf2, 0xe2, 0x37, 0x41, 0x09, 0x86, 0x52, 0x3f, 0xac, 0xa4, 0x98, 0x4e, 0x42, 0x6c, 0x81,
    0x64, 0x31, 0x6b, 0xfd, 0xf8, 0x01, 0x75, 0x14, 0xac, 0xb5, 0x18, 0x2f, 0xef, 0xd5, 0x42, 0x4d,
    0x2d, 0x39, 0x2c, 0x11, 0x24, 0x22, 0x0f, 0xac, 0x65, 0xbf, 0xd6, 0xda, 0xef, 0x82, 0x00, 0xfb,
    0x62, 0x2c, 0x8d, 0xd8, 0xb6, 0x77, 0x6e, 0x1a, 0x2a, 0xa5, 0x34, 0xda, 0xad, 0x75, 0x64, 0x88,
    0x6c, 0xb0, 0x18, 0xce, 0xc8, 0xed, 0x82, 0x5d, 0x4d, 0x18, 0x43, 0x89, 0x57, 0x06, 0xfd, 0xc2,
    0x5c, 0x82, 0x23, 0x2b, 0x43, 0x7f, 0x55, 0xec, 0xf8, 0xfb, 0x23, 0xed, 0x49, 0x92, 0x1d, 0xcf,
    0x3b, 0x6a, 0xad, 0x42, 0x07, 0x1a, 0x76, 0x5e, 0xda, 0x5a, 0x23, 0x44, 0x1d, 0x2d, 0xc9, 0xec,
    0x61, 0xf2, 0x9b, 0x4f, 0xb4, 0x12, 0x33, 0x4d, 0x6a, 0x86, 0xe2, 0xf0, 0xd9, 0x4d, 0x45, 0x7a,
    0x09, 0x8a, 0x95, 0xed, 0xd9, 0x86, 0x2a, 0xf2, 0xc6, 0xfd, 0x72, 0x2f, 0x3d, 0x18, 0x9f, 0x7f,
    0xab, 0x50, 0x48, 0x85, 0x71, 0x0d, 0x68, 0x55, 0x91, 0x96, 0xa2, 0x87, 0x51, 0xda, 0xf8, 0x4c,
    0xb0, 0x45, 0xbd, 0x9f, 0x98, 0x8d, 0x5a, 0x50, 0x47, 0x65, 0x68, 0x6f, 0xc3, 0x08, 0x78, 0x4c,
    0x90, 0xc2, 0x56, 0xa9, 0x62, 0x03, 0xd1, 0xbd, 0x77, 0x54, 0x70, 0x6a, 0x96, 0xce, 0xbd, 0xe0,
    0x57, 0xcb, 0xf4, 0x4d, 0x2c, 0x8f, 0xb8, 0x2c, 0xae, 0x4e, 0x31, 0x4d, 0xee, 0xb9, 0x50, 0x31,
    0x75, 0x30, 0xff, 0xb1, 0xfc, 0xef, 0x2e, 0x05, 0x08, 0x28, 0x3d, 0x44, 0x8a, 0x4a, 0x03, 0xe3,
    0x54, 0x69, 0x13, 0xd5, 0x9b, 0x68, 0x12, 0x5b, 0x4a, 0xcf, 0xa2, 0xb9, 0x50, 0x9f, 0xc0, 0xcc,
    0x1b, 0xcd, 0x10, 0xd7, 0x92, 0x29, 0x65, 0x1e, 0x02, 0x8d, 0x08, 0x4e, 0x68, 0xd3, 0x70, 0xf7,
];

const CTRL_MSG_LOGIN_PIN_REQ: u16 = 0x0004;
const CTRL_MSG_SESSION_ID: u16 = 0x0033;
const CTRL_MSG_GOTO_BED: u16 = 0x0050;
const CTRL_MSG_HEARTBEAT_REQ: u16 = 0x00fe;
const CTRL_MSG_HEARTBEAT_REP: u16 = 0x01fe;
const SESSION_OSTYPE: &[u8] = b"Win10.0.0\0";

type HmacSha256 = Hmac<Sha256>;
type Aes128CfbEnc = cfb_mode::Encryptor<Aes128>;
type Aes128CfbDec = cfb_mode::Decryptor<Aes128>;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DdpHost {
    pub ip: String,
    pub status_code: Option<u16>,
    pub status_reason: String,
    /// "awake", "standby", or "unknown"
    pub state: String,
    pub host_id: Option<String>,
    pub host_name: Option<String>,
    pub host_type: Option<String>,
    pub system_version: Option<String>,
    pub running_app_name: Option<String>,
    pub headers: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegistrationResult {
    pub host: String,
    pub nickname: Option<String>,
    pub regist_key_plaintext: String,
    pub user_credential: u64,
    pub rp_key_hex: Option<String>,
    pub rp_key_type: Option<String>,
    pub mac: Option<String>,
    pub account_id_b64: String,
    pub registered_at: u64,
}

pub fn format_search_packet(protocol_version: &str) -> Vec<u8> {
    format!("SRCH * HTTP/1.1\ndevice-discovery-protocol-version:{protocol_version}\n\0")
        .into_bytes()
}

pub fn format_wakeup_packet(user_credential: u64, protocol_version: &str) -> Vec<u8> {
    format!(
        concat!(
            "WAKEUP * HTTP/1.1\n",
            "client-type:vr\n",
            "auth-type:R\n",
            "model:w\n",
            "app-type:r\n",
            "user-credential:{cred}\n",
            "device-discovery-protocol-version:{ver}\n\0",
        ),
        cred = user_credential,
        ver = protocol_version
    )
    .into_bytes()
}

pub fn parse_regist_key_to_credential(regist_key_hex: &str) -> Result<u64, String> {
    let cleaned = regist_key_hex
        .trim()
        .to_ascii_lowercase()
        .replace([':', ' '], "");
    let stripped = cleaned.strip_prefix("0x").unwrap_or(&cleaned);
    if stripped.is_empty() || stripped.len() > 16 {
        return Err(format!("invalid regist key hex length: {}", stripped.len()));
    }
    u64::from_str_radix(stripped, 16).map_err(|e| format!("invalid regist key hex: {e}"))
}

pub fn parse_ddp_response(raw: &[u8], sender_ip: &str) -> DdpHost {
    let end = raw.iter().rposition(|&b| b != 0).map_or(0, |i| i + 1);
    let text = String::from_utf8_lossy(&raw[..end]);
    let mut lines = text.lines().map(str::trim).filter(|l| !l.is_empty());

    let mut status_code = None;
    let mut status_reason = String::new();
    if let Some(status_line) = lines.next() {
        let mut parts = status_line.splitn(3, char::is_whitespace);
        let proto = parts.next().unwrap_or("");
        if proto.to_ascii_uppercase().starts_with("HTTP/") {
            if let Some(code_s) = parts.next() {
                status_code = code_s.parse::<u16>().ok();
            }
            if let Some(reason) = parts.next() {
                status_reason = reason.trim().to_string();
            }
        }
    }

    let mut headers = BTreeMap::new();
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        }
    }

    let state = match status_code {
        Some(200) => "awake",
        Some(620) => "standby",
        _ => "unknown",
    }
    .to_string();

    DdpHost {
        ip: sender_ip.to_string(),
        status_code,
        status_reason,
        state,
        host_id: headers.get("host-id").cloned(),
        host_name: headers.get("host-name").cloned(),
        host_type: headers.get("host-type").cloned(),
        system_version: headers.get("system-version").cloned(),
        running_app_name: headers.get("running-app-name").cloned(),
        headers,
    }
}

pub fn search(host: Option<&str>, timeout: Duration, ps4: bool) -> Result<Vec<DdpHost>, String> {
    let (port, ver) = if ps4 {
        (PS4_DDP_PORT, PS4_DDP_VERSION)
    } else {
        (PS5_DDP_PORT, PS5_DDP_VERSION)
    };
    let packet = format_search_packet(ver);
    let target_ip = host.unwrap_or("255.255.255.255");
    let target: SocketAddr = format!("{target_ip}:{port}")
        .parse()
        .map_err(|e| format!("invalid target address: {e}"))?;

    let sock = UdpSocket::bind("0.0.0.0:0").map_err(|e| format!("udp bind failed: {e}"))?;
    sock.set_broadcast(true)
        .map_err(|e| format!("set_broadcast failed: {e}"))?;
    sock.set_read_timeout(Some(Duration::from_millis(250)))
        .map_err(|e| format!("set_read_timeout failed: {e}"))?;
    sock.send_to(&packet, target)
        .map_err(|e| format!("udp send failed: {e}"))?;

    let mut found: BTreeMap<String, DdpHost> = BTreeMap::new();
    let deadline = Instant::now() + timeout;
    let mut buf = [0u8; 4096];
    while Instant::now() < deadline {
        match sock.recv_from(&mut buf) {
            Ok((n, addr)) => {
                let ip = addr.ip().to_string();
                let parsed = parse_ddp_response(&buf[..n], &ip);
                let key = parsed.host_id.clone().unwrap_or(ip);
                found.insert(key, parsed);
                if host.is_some() {
                    break;
                }
            }
            Err(e)
                if e.kind() == std::io::ErrorKind::WouldBlock
                    || e.kind() == std::io::ErrorKind::TimedOut =>
            {
                continue;
            }
            Err(e) => return Err(format!("udp recv failed: {e}")),
        }
    }
    Ok(found.into_values().collect())
}

pub fn wakeup(
    host: &str,
    user_credential: u64,
    ps4: bool,
    repeat: u32,
    interval: Duration,
) -> Result<(), String> {
    let (port, ver) = if ps4 {
        (PS4_DDP_PORT, PS4_DDP_VERSION)
    } else {
        (PS5_DDP_PORT, PS5_DDP_VERSION)
    };
    let packet = format_wakeup_packet(user_credential, ver);
    let target: SocketAddr = format!("{}:{port}", host.trim())
        .parse()
        .map_err(|e| format!("invalid target address: {e}"))?;

    let sock = UdpSocket::bind("0.0.0.0:0").map_err(|e| format!("udp bind failed: {e}"))?;
    sock.set_broadcast(true)
        .map_err(|e| format!("set_broadcast failed: {e}"))?;

    let count = repeat.max(1);
    for i in 0..count {
        sock.send_to(&packet, target)
            .map_err(|e| format!("wakeup send failed: {e}"))?;
        if i + 1 < count && !interval.is_zero() {
            std::thread::sleep(interval);
        }
    }
    Ok(())
}

pub fn derive_regist_bright(key_0_off: usize, pin: u32) -> Result<[u8; 16], String> {
    if key_0_off >= 0x20 {
        return Err(format!("key_0_off out of range: {key_0_off}"));
    }
    let mut bright = [0u8; 16];
    for i in 0..16 {
        bright[i] = PS5_KEYS_0[i * 0x20 + key_0_off];
    }
    let pin_be = pin.to_be_bytes();
    for j in 0..4 {
        bright[0x0c + j] ^= pin_be[j];
    }
    Ok(bright)
}

pub fn derive_aeropause(key_1_off: usize, ambassador: &[u8; 16]) -> Result<[u8; 16], String> {
    if key_1_off >= 0x20 {
        return Err(format!("key_1_off out of range: {key_1_off}"));
    }
    let mut out = [0u8; 16];
    let wurzelbert: u8 = (-0x2di8) as u8; // 0xd3
    for i in 0..16 {
        let k = PS5_KEYS_1[i * 0x20 + key_1_off];
        out[i] = (ambassador[i] ^ k)
            .wrapping_add(wurzelbert)
            .wrapping_add(i as u8);
    }
    Ok(out)
}

pub fn encode_psn_account_id_from_decimal(numeric_user_id: &str) -> Result<String, String> {
    let val: u64 = numeric_user_id
        .trim()
        .parse()
        .map_err(|e| format!("invalid PSN numeric user id: {e}"))?;
    Ok(BASE64.encode(val.to_le_bytes()))
}

pub fn derive_iv(ambassador: &[u8; 16], counter: u64) -> [u8; 16] {
    let mut mac = HmacSha256::new_from_slice(&HMAC_KEY_PS5).expect("valid HMAC key size");
    mac.update(ambassador);
    mac.update(&counter.to_be_bytes());
    let digest = mac.finalize().into_bytes();
    let mut iv = [0u8; 16];
    iv.copy_from_slice(&digest[..16]);
    iv
}

pub fn aes_128_cfb_encrypt(data: &[u8], key: &[u8; 16], iv: &[u8; 16]) -> Vec<u8> {
    let mut buf = data.to_vec();
    let cipher = Aes128CfbEnc::new(key.into(), iv.into());
    cipher.encrypt(&mut buf);
    buf
}

pub fn aes_128_cfb_decrypt(data: &[u8], key: &[u8; 16], iv: &[u8; 16]) -> Vec<u8> {
    let mut buf = data.to_vec();
    let cipher = Aes128CfbDec::new(key.into(), iv.into());
    cipher.decrypt(&mut buf);
    buf
}

pub fn build_regist_request(
    account_id_b64: &str,
    pin: u32,
    ambassador: &[u8; 16],
    prefix: &[u8; 0x1e0],
) -> Result<(Vec<u8>, [u8; 16], [u8; 16]), String> {
    let mut buf = *prefix;
    let key_0_off = (buf[0x18d] & 0x1f) as usize;
    let key_1_off = (buf[0] >> 3) as usize;

    let bright = derive_regist_bright(key_0_off, pin)?;
    let aeropause = derive_aeropause(key_1_off, ambassador)?;
    buf[0xc7..0xcf].copy_from_slice(&aeropause[8..16]);
    buf[0x191..0x199].copy_from_slice(&aeropause[0..8]);

    let inner = format!("Client-Type: {CLIENT_TYPE_MODERN}\r\nNp-AccountId: {account_id_b64}\r\n");
    let iv = derive_iv(ambassador, 0);
    let enc_inner = aes_128_cfb_encrypt(inner.as_bytes(), &bright, &iv);
    let payload_len = buf.len() + enc_inner.len();

    let header = format!(
        concat!(
            "POST /sie/ps5/rp/sess/rgst HTTP/1.1\r\n HTTP/1.1\r\n",
            "HOST: 10.0.2.15\r\n",
            "User-Agent: remoteplay Windows\r\n",
            "Connection: close\r\n",
            "Content-Length: {len}\r\n",
            "RP-Version: 1.0\r\n\r\n",
        ),
        len = payload_len
    );

    let mut req = Vec::with_capacity(header.len() + payload_len);
    req.extend_from_slice(header.as_bytes());
    req.extend_from_slice(&buf);
    req.extend_from_slice(&enc_inner);
    Ok((req, bright, iv))
}

fn parse_headers(raw: &str) -> BTreeMap<String, String> {
    let mut map = BTreeMap::new();
    for line in raw.lines() {
        if let Some((k, v)) = line.split_once(':') {
            map.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        }
    }
    map
}

fn hex_to_bytes(hex: &str) -> Result<Vec<u8>, String> {
    let s = hex.trim();
    if s.len() % 2 != 0 {
        return Err("odd hex length".into());
    }
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).map_err(|e| format!("invalid hex: {e}")))
        .collect()
}

pub fn parse_regist_payload(
    host: &str,
    account_id_b64: &str,
    plaintext: &[u8],
) -> Result<RegistrationResult, String> {
    let text = String::from_utf8_lossy(plaintext);
    let headers = parse_headers(&text);
    let reg_hex = headers
        .get("ps5-registkey")
        .ok_or_else(|| "PS5 registration response missing PS5-RegistKey".to_string())?;
    let reg_bytes = hex_to_bytes(reg_hex)?;
    let nul_pos = reg_bytes.iter().position(|&b| b == 0).unwrap_or(reg_bytes.len());
    let reg_plain = String::from_utf8_lossy(&reg_bytes[..nul_pos]).trim().to_string();
    let user_credential = parse_regist_key_to_credential(&reg_plain)?;

    let mac = headers.get("ps5-mac").and_then(|m| {
        if m.len() == 12 {
            Some(
                (0..12)
                    .step_by(2)
                    .map(|i| m[i..i + 2].to_ascii_uppercase())
                    .collect::<Vec<_>>()
                    .join(":"),
            )
        } else {
            None
        }
    });

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    Ok(RegistrationResult {
        host: host.to_string(),
        nickname: headers.get("ps5-nickname").cloned(),
        regist_key_plaintext: reg_plain,
        user_credential,
        rp_key_hex: headers.get("rp-key").cloned(),
        rp_key_type: headers.get("rp-keytype").cloned(),
        mac,
        account_id_b64: account_id_b64.to_string(),
        registered_at: now,
    })
}

pub fn register(
    host: &str,
    pin_str: &str,
    account_id_b64: &str,
    broadcast: bool,
    timeout: Duration,
) -> Result<RegistrationResult, String> {
    let digits: String = pin_str.chars().filter(|c| !c.is_whitespace() && *c != '-').collect();
    if digits.len() != 8 || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return Err("PS5 PIN must be exactly 8 digits".into());
    }
    let pin: u32 = digits.parse().map_err(|e| format!("invalid PIN: {e}"))?;

    let decoded_acc = BASE64
        .decode(account_id_b64.trim())
        .map_err(|e| format!("invalid base64 account id: {e}"))?;
    if decoded_acc.len() != 8 {
        return Err(format!("account id must decode to 8 bytes, got {}", decoded_acc.len()));
    }
    let norm_acc = BASE64.encode(&decoded_acc);

    // Step 1: UDP 9295 SRC3 -> RES3
    let target_udp: SocketAddr = format!("{}:{REGIST_PORT}", host.trim())
        .parse()
        .map_err(|e| format!("invalid host address: {e}"))?;
    let udp = UdpSocket::bind("0.0.0.0:0").map_err(|e| format!("udp bind failed: {e}"))?;
    udp.set_broadcast(broadcast)
        .map_err(|e| format!("set_broadcast failed: {e}"))?;
    udp.set_read_timeout(Some(Duration::from_millis(250)))
        .map_err(|e| format!("set_read_timeout failed: {e}"))?;
    udp.send_to(b"SRC3\0", target_udp)
        .map_err(|e| format!("SRC3 send failed: {e}"))?;

    let deadline = Instant::now() + timeout;
    let mut found_ip: Option<IpAddr> = None;
    let mut ubuf = [0u8; 256];
    while Instant::now() < deadline {
        match udp.recv_from(&mut ubuf) {
            Ok((n, addr)) if n >= 4 && &ubuf[..4] == b"RES3" => {
                found_ip = Some(addr.ip());
                break;
            }
            Ok(_) => continue,
            Err(e)
                if e.kind() == std::io::ErrorKind::WouldBlock
                    || e.kind() == std::io::ErrorKind::TimedOut =>
            {
                continue;
            }
            Err(e) => return Err(format!("RES3 recv failed: {e}")),
        }
    }
    let found_ip = found_ip.ok_or_else(|| {
        "Timed out waiting for RES3 from PS5. Keep 'Link Device' PIN screen open.".to_string()
    })?;

    std::thread::sleep(Duration::from_millis(100));

    // Step 2: TCP 9295 POST /sie/ps5/rp/sess/rgst
    let mut ambassador = [0u8; 16];
    getrandom::getrandom(&mut ambassador).map_err(|e| format!("rng failed: {e}"))?;
    let prefix = [b'A'; 0x1e0];
    let (req, bright, iv) = build_regist_request(&norm_acc, pin, &ambassador, &prefix)?;

    let tcp_addr = SocketAddr::new(found_ip, REGIST_PORT);
    let mut tcp = TcpStream::connect_timeout(&tcp_addr, timeout)
        .map_err(|e| format!("tcp connect failed: {e}"))?;
    tcp.set_read_timeout(Some(timeout)).ok();
    tcp.set_write_timeout(Some(timeout)).ok();
    tcp.write_all(&req)
        .map_err(|e| format!("tcp send failed: {e}"))?;

    let mut raw = Vec::new();
    let mut chunk = [0u8; 1500];
    let header_end = loop {
        if let Some(pos) = raw.windows(4).position(|w| w == b"\r\n\r\n") {
            break pos;
        }
        if raw.len() >= 4096 {
            return Err("PS5 HTTP response header too large".into());
        }
        let n = tcp.read(&mut chunk).map_err(|e| format!("tcp read failed: {e}"))?;
        if n == 0 {
            return Err("PS5 closed connection before completing HTTP header".into());
        }
        raw.extend_from_slice(&chunk[..n]);
    };

    let head_text = String::from_utf8_lossy(&raw[..header_end]);
    let mut lines = head_text.lines();
    let status_line = lines.next().unwrap_or("");
    let status_code = status_line
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse::<u16>().ok())
        .unwrap_or(0);
    let headers = parse_headers(&lines.collect::<Vec<_>>().join("\n"));
    if status_code != 200 {
        let reason = headers.get("rp-application-reason").cloned().unwrap_or_default();
        return Err(format!("PS5 registration HTTP {status_code} RP-Application-Reason={reason}"));
    }

    let content_len: usize = headers
        .get("content-length")
        .ok_or_else(|| "missing Content-Length".to_string())?
        .parse()
        .map_err(|e| format!("invalid Content-Length: {e}"))?;

    let mut body = raw[header_end + 4..].to_vec();
    while body.len() < content_len {
        let max_read = (content_len - body.len()).min(chunk.len());
        let n = tcp
            .read(&mut chunk[..max_read])
            .map_err(|e| format!("tcp body read failed: {e}"))?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&chunk[..n]);
    }
    body.truncate(content_len);

    let plaintext = aes_128_cfb_decrypt(&body, &bright, &iv);
    parse_regist_payload(&found_ip.to_string(), &norm_acc, &plaintext)
}

pub fn parse_rp_key_hex(rp_key_hex: &str) -> Result<[u8; 16], String> {
    let bytes = hex_to_bytes(rp_key_hex)?;
    if bytes.len() != 16 {
        return Err(format!("rp_key must be 16 bytes, got {}", bytes.len()));
    }
    let mut out = [0u8; 16];
    out.copy_from_slice(&bytes);
    Ok(out)
}

fn bytes_to_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

pub fn derive_session_auth(nonce: &[u8; 16], morning: &[u8; 16]) -> ([u8; 16], [u8; 16]) {
    let a_row = (nonce[0] >> 3) as usize * 16;
    let b_row = (nonce[7] >> 3) as usize * 16;
    let mut ambassador = [0u8; 16];
    let mut bright = [0u8; 16];
    for i in 0..16 {
        ambassador[i] =
            nonce[i].wrapping_sub(0x2d).wrapping_sub(i as u8) ^ PS5_AUTH_KEYS_A[a_row + i];
        bright[i] = morning[i].wrapping_add(0x18).wrapping_add(i as u8)
            ^ nonce[i]
            ^ PS5_AUTH_KEYS_B[b_row + i];
    }
    (bright, ambassador)
}

fn build_session_init_request(host: &str, port: u16, regist_key_plain: &str) -> Vec<u8> {
    let reg_hex = bytes_to_hex(regist_key_plain.as_bytes());
    format!(
        concat!(
            "GET /sie/ps5/rp/sess/init HTTP/1.1\r\n",
            "Host: {host}:{port}\r\n",
            "User-Agent: remoteplay Windows\r\n",
            "Connection: close\r\n",
            "Content-Length: 0\r\n",
            "RP-Registkey: {reg_hex}\r\n",
            "Rp-Version: 1.0\r\n\r\n",
        ),
        host = host,
        port = port,
        reg_hex = reg_hex,
    )
    .into_bytes()
}

fn build_ctrl_request(
    host: &str,
    port: u16,
    regist_key_plain: &str,
    did: &[u8; 32],
    bright: &[u8; 16],
    ambassador: &[u8; 16],
) -> Vec<u8> {
    let mut reg16 = [0u8; 16];
    let reg_src = regist_key_plain.as_bytes();
    let copy_len = reg_src.len().min(16);
    reg16[..copy_len].copy_from_slice(&reg_src[..copy_len]);

    let auth_b64 = BASE64.encode(aes_128_cfb_encrypt(&reg16, bright, &derive_iv(ambassador, 0)));
    let did_b64 = BASE64.encode(aes_128_cfb_encrypt(did, bright, &derive_iv(ambassador, 1)));
    let ostype_b64 = BASE64.encode(aes_128_cfb_encrypt(
        SESSION_OSTYPE,
        bright,
        &derive_iv(ambassador, 2),
    ));
    let bitrate_b64 = BASE64.encode(aes_128_cfb_encrypt(
        &[0u8; 4],
        bright,
        &derive_iv(ambassador, 3),
    ));
    let streaming_type_b64 = BASE64.encode(aes_128_cfb_encrypt(
        &1u32.to_le_bytes(),
        bright,
        &derive_iv(ambassador, 4),
    ));

    format!(
        concat!(
            "GET /sie/ps5/rp/sess/ctrl HTTP/1.1\r\n",
            "Host: {host}:{port}\r\n",
            "User-Agent: remoteplay Windows\r\n",
            "Connection: keep-alive\r\n",
            "Content-Length: 0\r\n",
            "RP-Auth: {auth_b64}\r\n",
            "RP-Version: 1.0\r\n",
            "RP-Did: {did_b64}\r\n",
            "RP-ControllerType: 3\r\n",
            "RP-ClientType: 11\r\n",
            "RP-OSType: {ostype_b64}\r\n",
            "RP-ConPath: 1\r\n",
            "RP-PadProcNo: 3\r\n",
            "RP-StartBitrate: {bitrate_b64}\r\n",
            "RP-StreamingType: {streaming_type_b64}\r\n\r\n",
        ),
        host = host,
        port = port,
        auth_b64 = auth_b64,
        did_b64 = did_b64,
        ostype_b64 = ostype_b64,
        bitrate_b64 = bitrate_b64,
        streaming_type_b64 = streaming_type_b64,
    )
    .into_bytes()
}

fn build_ctrl_frame(msg_type: u16, payload: &[u8]) -> Vec<u8> {
    let mut frame = Vec::with_capacity(8 + payload.len());
    frame.extend_from_slice(&(payload.len() as u32).to_be_bytes());
    frame.extend_from_slice(&msg_type.to_be_bytes());
    frame.extend_from_slice(&0u16.to_be_bytes());
    frame.extend_from_slice(payload);
    frame
}

fn format_rp_reason(reason: &str) -> String {
    let trimmed = reason.trim().trim_start_matches("0x").trim_start_matches("0X");
    match u32::from_str_radix(trimmed, 16).ok() {
        Some(0x80108b10) => "PS5 远程游玩正被其他设备占用 (0x80108b10)".into(),
        Some(0x80108b09) => "PS5 绑定凭据失效，请重新 PIN 绑定 (0x80108b09)".into(),
        Some(0x80108b02) => "PSN 账号不匹配，请重新 PIN 绑定 (0x80108b02)".into(),
        Some(0x80108b15) => "PS5 远程游玩服务异常 (0x80108b15)".into(),
        Some(0x80108b11) => "PS5 远程游玩协议版本不匹配 (0x80108b11)".into(),
        _ if !reason.trim().is_empty() => format!("RP-Application-Reason={}", reason.trim()),
        _ => "未知原因".into(),
    }
}

fn read_http_response_head(tcp: &mut TcpStream) -> Result<(u16, BTreeMap<String, String>, Vec<u8>), String> {
    let mut raw = Vec::new();
    let mut chunk = [0u8; 1500];
    let header_end = loop {
        if let Some(pos) = raw.windows(4).position(|w| w == b"\r\n\r\n") {
            break pos;
        }
        if raw.len() >= 4096 {
            return Err("PS5 HTTP response header too large".into());
        }
        let n = tcp.read(&mut chunk).map_err(|e| format!("tcp read failed: {e}"))?;
        if n == 0 {
            return Err("PS5 closed connection before completing HTTP header".into());
        }
        raw.extend_from_slice(&chunk[..n]);
    };
    let head_text = String::from_utf8_lossy(&raw[..header_end]);
    let mut lines = head_text.lines();
    let status_line = lines.next().unwrap_or("");
    let status_code = status_line
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse::<u16>().ok())
        .unwrap_or(0);
    let headers = parse_headers(&lines.collect::<Vec<_>>().join("\n"));
    let trailing = raw[header_end + 4..].to_vec();
    Ok((status_code, headers, trailing))
}

pub fn sleep(
    host: &str,
    regist_key_plain: &str,
    rp_key: &[u8; 16],
    timeout: Duration,
) -> Result<(), String> {
    sleep_on_port(host, REGIST_PORT, regist_key_plain, rp_key, timeout)
}

pub fn sleep_on_port(
    host: &str,
    port: u16,
    regist_key_plain: &str,
    rp_key: &[u8; 16],
    timeout: Duration,
) -> Result<(), String> {
    let host_trimmed = host.trim();
    if host_trimmed.is_empty() {
        return Err("缺少 PS5 IP 地址".into());
    }
    let reg_plain = regist_key_plain.trim();
    if reg_plain.is_empty() {
        return Err("PS5 注册凭据为空，请重新 PIN 绑定".into());
    }
    let addr: SocketAddr = format!("{host_trimmed}:{port}")
        .parse()
        .map_err(|e| format!("无效的 PS5 地址: {e}"))?;

    // Step 1: GET /sie/ps5/rp/sess/init to obtain RP-Nonce
    let mut init_tcp = TcpStream::connect_timeout(&addr, timeout)
        .map_err(|e| format!("连接 PS5 会话端口失败: {e}"))?;
    init_tcp.set_read_timeout(Some(timeout)).ok();
    init_tcp.set_write_timeout(Some(timeout)).ok();
    let init_req = build_session_init_request(host_trimmed, port, reg_plain);
    init_tcp
        .write_all(&init_req)
        .map_err(|e| format!("发送 sess/init 失败: {e}"))?;
    let (init_status, init_headers, _) = read_http_response_head(&mut init_tcp)?;
    drop(init_tcp);
    if init_status != 200 {
        let reason = init_headers.get("rp-application-reason").map(String::as_str).unwrap_or("");
        return Err(format!("PS5 会话初始化失败 (HTTP {init_status}): {}", format_rp_reason(reason)));
    }
    let nonce_b64 = init_headers
        .get("rp-nonce")
        .ok_or_else(|| "PS5 sess/init 响应缺少 RP-Nonce".to_string())?;
    let nonce_vec = BASE64
        .decode(nonce_b64.trim())
        .map_err(|e| format!("解析 RP-Nonce 失败: {e}"))?;
    if nonce_vec.len() != 16 {
        return Err(format!("RP-Nonce 长度异常: {}", nonce_vec.len()));
    }
    let mut nonce = [0u8; 16];
    nonce.copy_from_slice(&nonce_vec);

    let (bright, ambassador) = derive_session_auth(&nonce, rp_key);
    std::thread::sleep(Duration::from_millis(10));

    // Step 2: GET /sie/ps5/rp/sess/ctrl
    let mut did = [0u8; 32];
    did[..10].copy_from_slice(&[0x00, 0x18, 0x00, 0x00, 0x00, 0x07, 0x00, 0x40, 0x00, 0x80]);
    getrandom::getrandom(&mut did[10..26]).map_err(|e| format!("rng failed: {e}"))?;

    let mut ctrl_tcp = TcpStream::connect_timeout(&addr, timeout)
        .map_err(|e| format!("连接 PS5 控制通道失败: {e}"))?;
    ctrl_tcp.set_read_timeout(Some(Duration::from_millis(500))).ok();
    ctrl_tcp.set_write_timeout(Some(timeout)).ok();
    let ctrl_req = build_ctrl_request(host_trimmed, port, reg_plain, &did, &bright, &ambassador);
    ctrl_tcp
        .write_all(&ctrl_req)
        .map_err(|e| format!("发送 sess/ctrl 失败: {e}"))?;
    let (ctrl_status, ctrl_headers, mut recv_buf) = read_http_response_head(&mut ctrl_tcp)?;
    if ctrl_status != 200 {
        let reason = ctrl_headers.get("rp-application-reason").map(String::as_str).unwrap_or("");
        return Err(format!("PS5 控制通道建立失败 (HTTP {ctrl_status}): {}", format_rp_reason(reason)));
    }

    let mut remote_counter: u64 = 0;
    if let Some(st_b64) = ctrl_headers.get("rp-server-type") {
        if let Ok(st_bytes) = BASE64.decode(st_b64.trim()) {
            if st_bytes.len() == 16 {
                let _ = aes_128_cfb_decrypt(&st_bytes, &bright, &derive_iv(&ambassador, remote_counter));
                remote_counter += 1;
            }
        }
    }

    // Step 3: Read ctrl frames until SESSION_ID (0x33), reply heartbeat, then send GOTO_BED (0x50)
    let deadline = Instant::now() + timeout;
    let mut chunk = [0u8; 2048];
    let mut goto_bed_sent = false;
    while Instant::now() < deadline {
        while recv_buf.len() >= 8 {
            let payload_len = u32::from_be_bytes([recv_buf[0], recv_buf[1], recv_buf[2], recv_buf[3]]) as usize;
            let msg_type = u16::from_be_bytes([recv_buf[4], recv_buf[5]]);
            if payload_len > 65536 {
                return Err(format!("PS5 控制消息长度异常: {payload_len}"));
            }
            if recv_buf.len() < 8 + payload_len {
                break;
            }
            let payload = recv_buf[8..8 + payload_len].to_vec();
            recv_buf.drain(..8 + payload_len);
            if payload_len > 0 {
                let _ = aes_128_cfb_decrypt(&payload, &bright, &derive_iv(&ambassador, remote_counter));
                remote_counter += 1;
            }
            match msg_type {
                CTRL_MSG_HEARTBEAT_REQ => {
                    let hb = build_ctrl_frame(CTRL_MSG_HEARTBEAT_REP, &[]);
                    let _ = ctrl_tcp.write_all(&hb);
                }
                CTRL_MSG_LOGIN_PIN_REQ => {
                    return Err("PS5 开启了登录密码锁定，暂不支持自动进入待机".into());
                }
                CTRL_MSG_SESSION_ID => {
                    let bed = build_ctrl_frame(CTRL_MSG_GOTO_BED, &[]);
                    ctrl_tcp
                        .write_all(&bed)
                        .map_err(|e| format!("发送 GOTO_BED 指令失败: {e}"))?;
                    let _ = ctrl_tcp.flush();
                    goto_bed_sent = true;
                    std::thread::sleep(Duration::from_millis(350));
                    return Ok(());
                }
                _ => {}
            }
        }
        match ctrl_tcp.read(&mut chunk) {
            Ok(0) => {
                if goto_bed_sent {
                    return Ok(());
                }
                return Err("PS5 在返回会话 ID 前关闭了控制连接".into());
            }
            Ok(n) => recv_buf.extend_from_slice(&chunk[..n]),
            Err(e)
                if e.kind() == std::io::ErrorKind::WouldBlock
                    || e.kind() == std::io::ErrorKind::TimedOut =>
            {
                continue;
            }
            Err(e) => {
                if goto_bed_sent {
                    return Ok(());
                }
                return Err(format!("读取 PS5 控制通道失败: {e}"));
            }
        }
    }
    if goto_bed_sent {
        Ok(())
    } else {
        Err("等待 PS5 会话确认超时，未能发送待机指令".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_ddp_packets_and_responses() {
        assert_eq!(
            format_search_packet(PS5_DDP_VERSION),
            b"SRCH * HTTP/1.1\ndevice-discovery-protocol-version:00030010\n\0"
        );
        let cred = parse_regist_key_to_credential("0x01020304").unwrap();
        assert_eq!(cred, 0x01020304);
        let wake = format_wakeup_packet(cred, PS5_DDP_VERSION);
        assert!(wake.ends_with(b"\0"));
        let wake_s = String::from_utf8(wake).unwrap();
        assert!(wake_s.contains(&format!("user-credential:{cred}\n")));

        let standby = parse_ddp_response(
            b"HTTP/1.1 620 Server Standby\nhost-id:AABBCCDDEEFF\nhost-name:PS5-Test\n\0",
            "192.168.1.50",
        );
        assert_eq!(standby.state, "standby");
        assert_eq!(standby.host_name.as_deref(), Some("PS5-Test"));

        let awake = parse_ddp_response(
            b"HTTP/1.1 200 Ok\nhost-id:AABBCCDDEEFF\nrunning-app-name:ProsperoSunshine\n\0",
            "192.168.1.50",
        );
        assert_eq!(awake.state, "awake");
        assert_eq!(awake.running_app_name.as_deref(), Some("ProsperoSunshine"));
    }

    #[test]
    fn test_chiaki_ps5_official_vectors() {
        let amb_iv = hex_to_bytes("3e7e7a825973adab2f694346bd44dab5").unwrap();
        let amb_iv_arr: [u8; 16] = amb_iv.try_into().unwrap();
        assert_eq!(
            derive_iv(&amb_iv_arr, 0),
            hex_to_bytes("9044408273f8044dca767b5a16394d64").unwrap().as_slice()
        );
        assert_eq!(
            derive_regist_bright(0x1e, 78703893).unwrap(),
            hex_to_bytes("e29d644c141b9d617431a56d34cfc17f").unwrap().as_slice()
        );
        let key_pre: [u8; 16] = hex_to_bytes("a44e2a165e20d30faa118bc77ca7dc11")
            .unwrap()
            .try_into()
            .unwrap();
        let iv_pre: [u8; 16] = hex_to_bytes("3fd0830ac730fc56752dbeb82c68a704")
            .unwrap()
            .try_into()
            .unwrap();
        let pt = hex_to_bytes("080d80c7b22b9ff3e2d7c8a5b092d5008de6d774").unwrap();
        let ct_exp = hex_to_bytes("5b7223d3e8d956a7b8706f68cb28852a06a5d2e0").unwrap();
        let ct = aes_128_cfb_encrypt(&pt, &key_pre, &iv_pre);
        assert_eq!(ct, ct_exp);
        assert_eq!(aes_128_cfb_decrypt(&ct, &key_pre, &iv_pre), pt);
    }

    #[test]
    fn test_regist_payload_parse() {
        let sample = format!(
            "PS5-Nickname: PS5-LivingRoom\r\nPS5-RegistKey: 3161326233633464\r\nPS5-Mac: aabbccddeeff\r\nRP-Key: {}\r\n",
            "11".repeat(16)
        );
        let res = parse_regist_payload("192.168.1.50", "AAAAAAAAAAA=", sample.as_bytes()).unwrap();
        assert_eq!(res.regist_key_plaintext, "1a2b3c4d");
        assert_eq!(res.user_credential, 0x1a2b3c4d);
        assert_eq!(res.mac.as_deref(), Some("AA:BB:CC:DD:EE:FF"));
    }

    #[test]
    fn test_session_auth_and_goto_bed_loopback() {
        let nonce: [u8; 16] = hex_to_bytes("ae92e764882651ef89018cfa696c6938")
            .unwrap()
            .try_into()
            .unwrap();
        let morning: [u8; 16] = hex_to_bytes("74a59c9693c2083ba6a84ba050fa8e5a")
            .unwrap()
            .try_into()
            .unwrap();
        let (bright, amb) = derive_session_auth(&nonce, &morning);
        assert_eq!(
            amb,
            hex_to_bytes("1cf14bf30a3f0cb37882b417a3557c5f").unwrap().as_slice()
        );
        assert_eq!(
            bright,
            hex_to_bytes("571cae64db1659b047e0dc7d9739de5a").unwrap().as_slice()
        );
        assert_eq!(
            build_ctrl_frame(CTRL_MSG_GOTO_BED, &[]),
            [0, 0, 0, 0, 0x00, 0x50, 0x00, 0x00]
        );

        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let reg_plain = "1a2b3c4d";
        let server = std::thread::spawn(move || {
            // 1) sess/init
            let (mut s1, _) = listener.accept().unwrap();
            let mut buf1 = [0u8; 1024];
            let n1 = s1.read(&mut buf1).unwrap();
            let req1 = String::from_utf8_lossy(&buf1[..n1]);
            assert!(req1.starts_with("GET /sie/ps5/rp/sess/init HTTP/1.1\r\n"));
            assert!(req1.contains("RP-Registkey: 3161326233633464\r\n"));
            let nonce_b64 = BASE64.encode(nonce);
            let resp1 = format!(
                "HTTP/1.1 200 OK\r\nRP-Nonce: {nonce_b64}\r\nRp-Version: 1.0\r\nContent-Length: 0\r\n\r\n"
            );
            s1.write_all(resp1.as_bytes()).unwrap();
            drop(s1);

            // 2) sess/ctrl
            let (mut s2, _) = listener.accept().unwrap();
            let mut buf2 = [0u8; 2048];
            let n2 = s2.read(&mut buf2).unwrap();
            let req2 = String::from_utf8_lossy(&buf2[..n2]);
            assert!(req2.starts_with("GET /sie/ps5/rp/sess/ctrl HTTP/1.1\r\n"));
            let mut auth_header = "";
            for line in req2.lines() {
                if let Some(v) = line.strip_prefix("RP-Auth: ") {
                    auth_header = v.trim();
                }
            }
            let auth_enc = BASE64.decode(auth_header).unwrap();
            let auth_dec = aes_128_cfb_decrypt(&auth_enc, &bright, &derive_iv(&amb, 0));
            assert_eq!(&auth_dec[..reg_plain.len()], reg_plain.as_bytes());

            let st_enc = aes_128_cfb_encrypt(&[2u8; 16], &bright, &derive_iv(&amb, 0));
            let st_b64 = BASE64.encode(st_enc);
            let resp2 = format!(
                "HTTP/1.1 200 OK\r\nRP-Server-Type: {st_b64}\r\nContent-Length: 0\r\n\r\n"
            );
            s2.write_all(resp2.as_bytes()).unwrap();

            // Send HEARTBEAT_REQ then SESSION_ID
            s2.write_all(&build_ctrl_frame(CTRL_MSG_HEARTBEAT_REQ, &[])).unwrap();
            let sid_plain = b"\x4aABCDEFGHIJKLMNOPQRSTUVWXYZ123456";
            let sid_enc = aes_128_cfb_encrypt(sid_plain, &bright, &derive_iv(&amb, 1));
            s2.write_all(&build_ctrl_frame(CTRL_MSG_SESSION_ID, &sid_enc)).unwrap();
            s2.flush().unwrap();

            let mut reply = [0u8; 16];
            s2.read_exact(&mut reply).unwrap();
            assert_eq!(
                u16::from_be_bytes([reply[4], reply[5]]),
                CTRL_MSG_HEARTBEAT_REP
            );
            assert_eq!(
                u16::from_be_bytes([reply[12], reply[13]]),
                CTRL_MSG_GOTO_BED
            );
        });

        sleep_on_port("127.0.0.1", port, reg_plain, &morning, Duration::from_secs(3)).unwrap();
        server.join().unwrap();
    }
}
