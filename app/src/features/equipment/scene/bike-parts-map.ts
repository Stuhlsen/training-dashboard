/* Welche Bauteile der Modelldatei zu welcher Teile-Art gehören (Fahrplan 37, V2).
   Quelle: planning/werkzeuge/3d-rad/teile-gruppen.json. */

export const BIKE_PARTS: Readonly<Record<string, readonly string[]>> = {
  chain: ["chain_loop"],
  cassette: ["cassette"],
  chainrings: ["chainring_big", "chainring_small", "chainring_bolts"],
  bottom_bracket: ["bb_bearing_right", "grease_bb_right", "bb_bearing_left", "grease_bb_left"],
  crank: ["crank_bolts", "crank_cap", "grease_crank_axle", "grease_crank_bolts"],
  pedals: ["grease_pedal_right", "grease_pedal_left"],
  derailleurs: ["pulley_upper", "pulley_lower", "rear_mech", "front_mech", "mech_hanger", "mech_bolt", "grease_mech_bolt"],
  cables: ["shift_housing_rear_bar", "shift_housing_rear_frame", "shift_housing_front_bar", "shift_housing_front_frame", "shift_cable_front"],
  tire_front: ["tyre_front"],
  tire_rear: ["tyre_rear"],
  sealant: ["sealant_front", "valve_front", "sealant_rear", "valve_rear"],
  brake_pads_front: ["brake_pad_front_outer", "brake_pad_front_inner", "brake_pad_pin_front"],
  brake_pads_rear: ["brake_pad_rear_outer", "brake_pad_rear_inner", "brake_pad_pin_rear"],
  brake_rotor_front: ["lockring_front", "rotor_front"],
  brake_rotor_rear: ["lockring_rear", "rotor_rear"],
  brake_hydraulics: ["brake_piston_front_outer", "brake_piston_front_inner", "bleed_nipple_front", "hose_nut_front", "brake_piston_rear_outer", "brake_piston_rear_inner", "bleed_nipple_rear", "hose_nut_rear", "caliper_bolt_front_1", "caliper_bolt_rear_1", "caliper_bolt_front_2", "caliper_bolt_rear_2", "brake_hose_front", "brake_hose_rear_bar", "brake_hose_rear_frame", "brake_fluid_front", "brake_fluid_rear_bar", "brake_fluid_rear_frame"],
  wheel_bearings_front: ["hub_front_bearing_left", "hub_front_bearing_right"],
  wheel_bearings_rear: ["hub_rear_bearing_left", "hub_rear_bearing_right"],
  freehub: ["freehub_bearing", "freehub_body", "grease_freehub"],
  axles: ["grease_axle_front", "grease_axle_rear", "axle_front", "axle_rear"],
  headset: ["headset_upper", "grease_headset_upper", "headset_lower", "grease_headset_lower"],
  bolts_cockpit: ["faceplate_bolt_1", "grease_faceplate_bolt_1", "faceplate_bolt_2", "grease_faceplate_bolt_2", "faceplate_bolt_3", "grease_faceplate_bolt_3", "faceplate_bolt_4", "grease_faceplate_bolt_4", "stem_bolt_lower", "grease_stem_bolt_lower", "stem_bolt_upper", "grease_stem_bolt_upper", "top_cap", "top_cap_bolt", "grease_top_cap_bolt", "expander"],
  seatpost: ["saddle_bolt_front", "grease_saddle_bolt_front", "saddle_bolt_rear", "grease_saddle_bolt_rear", "seat_clamp_bolt", "grease_seat_clamp_bolt", "grease_seatpost"],
  saddle: ["saddle", "rails"],
  bar_tape: ["tape_left", "tape_right"],
  hoods: ["hood_left", "hood_right"],
  small_parts: ["bottle_bolt_1", "grease_bottle_bolt_1", "bottle_bolt_2", "grease_bottle_bolt_2", "bottle_bolt_3", "grease_bottle_bolt_3", "bottle_bolt_4", "grease_bottle_bolt_4", "chainstay_protector_front", "chainstay_protector_rear"],
};

const PART_BY_BODY = new Map(Object.entries(BIKE_PARTS).flatMap(([partType, bodies]) => bodies.map((body) => [body, partType])));

/** null = nicht wartbar, z. B. der Rahmen. */
export const partTypeOfBody = (body: string): string | null => PART_BY_BODY.get(body) ?? null;
