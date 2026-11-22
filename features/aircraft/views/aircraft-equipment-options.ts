export const flightTypes = ["General Aviation", "Scheduled Service", "Non-Scheduled Service", "Military", "Other"];
export const wakeTurbulenceCategories = ["Light", "Medium", "Heavy"];

export const transponderTypes = [
  "C — Mode A and Mode C",
  "N — No transponder capability",
  "A — Mode A without Mode C",
  "X — Mode S without aircraft ID or altitude",
  "P — Mode S with altitude, without aircraft ID",
  "I — Mode S with aircraft ID, without altitude",
  "S — Mode S with aircraft ID and altitude",
  "E — Mode S with aircraft ID, altitude, and extended squitter",
  "H — Mode S with aircraft ID, altitude, and enhanced surveillance",
  "L — Mode S with aircraft ID, altitude, enhanced surveillance, and extended squitter",
];

export const adsEquipment = [
  ["B1", "ADS-B Out on 1090 MHz"],
  ["B2", "ADS-B Out and In on 1090 MHz"],
  ["U1", "ADS-B Out using UAT"],
  ["U2", "ADS-B Out and In using UAT"],
  ["V1", "ADS-B Out using VDL Mode 4"],
  ["V2", "ADS-B Out and In using VDL Mode 4"],
  ["D1", "ADS-C with FANS 1/A"],
  ["G1", "ADS-C with ATN"],
] as const;

export const cpdlcEquipment = [
  ["J1", "CPDLC ATN VDL Mode 2"],
  ["J2", "CPDLC FANS 1/A HFDL"],
  ["J3", "CPDLC FANS 1/A VDL Mode A"],
  ["J4", "CPDLC FANS 1/A VDL Mode 2"],
  ["J5", "CPDLC FANS 1/A SATCOM (Inmarsat)"],
  ["J6", "CPDLC FANS 1/A SATCOM (MTSAT)"],
  ["J7", "CPDLC FANS 1/A SATCOM (Iridium)"],
  ["DAT/1FANS2PDC", "Include in item 18"],
  ["DAT/1FANSP", "Include in item 18"],
  ["DAT/1FANSE", "Include in item 18"],
  ["DAT/1FANSE2PDC", "Include in item 18"],
  ["DAT/1FANSER2PDC", "Include in item 18"],
  ["DAT/1FANSER", "Include in item 18"],
] as const;

export const pbcsEquipment = [
  ["P1", "CPDLC RCP 400"],
  ["P2", "CPDLC RCP 240"],
  ["P3", "SATVOICE RCP 400"],
  ["RCP130", "Required communication performance"],
  ["RCP240", "Required communication performance"],
  ["RCP400", "Required communication performance"],
  ["RSP160", "Required surveillance performance"],
  ["RSP180", "Required surveillance performance"],
  ["RSP400", "Required surveillance performance"],
] as const;

export const rnavEquipment = [
  ["A1", "RNAV 10 (RNP 10)"],
  ["B1", "RNAV 5 (B2 through B5)"],
  ["B2", "RNAV 5 GNSS"],
  ["B3", "RNAV 5 DME/DME"],
  ["B4", "RNAV 5 VOR/DME"],
  ["B5", "RNAV 5 INS or IRS"],
  ["B6", "RNAV 5 Loran C"],
  ["C1", "RNAV 2 (all sensors)"],
  ["C2", "RNAV 2 GNSS"],
  ["C3", "RNAV 2 DME/DME"],
  ["C4", "RNAV 2 DME/DME/IRU"],
  ["D1", "RNAV 1 (all sensors)"],
  ["D2", "RNAV 1 GNSS"],
  ["D3", "RNAV 1 DME/DME"],
  ["D4", "RNAV 1 DME/DME/IRU"],
  ["L1", "RNP 4"],
  ["RNP 2", "Unspecified"],
  ["M1", "RNP 2 continental"],
  ["M2", "RNP 2 oceanic or remote"],
  ["O1", "RNP 1 (all sensors)"],
  ["O2", "RNP 1 GNSS"],
  ["O3", "RNP 1 DME/DME"],
  ["O4", "RNP 1 DME/DME/IRU"],
  ["S1", "RNP approach"],
  ["S2", "RNP approach with Baro-VNAV"],
  ["T1", "RNP AR approach with RF"],
  ["T2", "RNP AR approach without RF"],
  ["Z1", "Authorized for radius-to-fix operations"],
] as const;

export const acarsEquipment = [
  ["E1", "ACARS with FMC waypoint reporting"],
  ["E2", "ACARS with weather information"],
  ["E3", "ACARS with PDC"],
  ["M1", "SATCOM ATC communication (Inmarsat)"],
  ["M2", "SATCOM ATC communication (MTSAT)"],
  ["M3", "SATCOM ATC communication (Iridium)"],
] as const;

export const radioEquipment = [
  "GBAS", "LPV", "Loran C", "DME", "ADF", "GPS", "HF", "INS", "ILS", "VOR", "TACAN", "UHF", "VHF", "RVSM", "HLA", "8.33 kHz spacing",
];
