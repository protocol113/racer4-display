export const size = 524288,
  block = 8192;
export const hex = (bytes) =>
  Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
export const hash = async (bytes) =>
  hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
export function check(ok, message) {
  if (!ok) throw Error(message);
}
export function equal(a, b) {
  return a.length === b.length && a.every((n, i) => b[i] === n);
}
const profiles = {
  "6d46fd0d8347925719d2160dbc87d0492bde0c4985d44313571d146fc88dbfe2":
    "Stock v23",
  "5a5ba49670beb06c9e51aecd5c1bf527bdfbcbae945a5cf5b958ad3099cf5bb5":
    "Stock v22",
  "0f2e22c71388a46040baf2cfd670399122dca98d7e8da613066367bd7dcf10a4":
    "Display 0.1",
  "3b87dee6868a3b08659c60554c2e67f3faa050b303128b678b21f9034ef9fcdb":
    "Display paired",
  f445f6fc971c62d1a7afa62d0d69fd4bf092fc013002cb1790f7779475fddd23: "Display",
  "3cd29b0e6ee2bfd167bede47c112768a9bfe16cf4254b33a71771f2e73afed7e":
    "Autoplay",
};
export async function identify(bytes) {
  check(bytes.length === size, "The controller backup is incomplete.");
  check(
    (await hash(bytes.slice(0, 16384))) ===
      "4c7774475065168443fed2276a5b723380976568a4dd00f88dd77e72ec407520",
    "Unknown bootloader. Keep your backup. No changes made.",
  );
  const code = new Uint8Array(size);
  code.set(bytes.slice(16384, 0x1c000), 16384);
  code.set(bytes.slice(0x4e000), 0x4e000);
  const key = await hash(
    new Uint8Array([...code.slice(16384, 0x1c000), ...code.slice(0x4e000)]),
  );
  check(
    profiles[key],
    "Unrecognized LED firmware. Keep your backup. No changes made.",
  );
  return profiles[key];
}
export async function prepare(old, base, delta) {
  const type = await identify(old);
  if (type === "Display") return old.slice();
  check(
    (await hash(base)) ===
      "efb6bd96cecaaeafd0ded02f5c68c30b6c6d7b2af0115f62fd33224808910dbb",
    "Incorrect v22 base file.",
  );
  const out = base.slice();
  for (const [offset, bytes] of delta) out.set(bytes, offset);
  check(
    (await hash(out)) ===
      "39ee5155e512a02154b5b870035534f2b8e25c1d2a199396599cb407587f70da",
    "Companion verification failed.",
  );
  if (type === "Stock v23") {
    out.fill(255, 0x2a001, 0x2c000);
    for (const [a, b, n] of migration) out.set(old.slice(a, a + n), b);
  } else out.set(old.slice(0x1c000, 0x4e000), 0x1c000);
  check(
    equal(out.slice(0, 16384), old.slice(0, 16384)) &&
      (await identify(out)) === "Display",
    "Invalid display image.",
  );
  return out;
}
export function plan(before, after) {
  check(
    before.length === size &&
      after.length === size &&
      equal(before.slice(0, 16384), after.slice(0, 16384)),
    "Bootloader or size mismatch.",
  );
  const changes = [];
  for (let i = size - block; i >= 16384; i -= block)
    if (!equal(before.slice(i, i + block), after.slice(i, i + block)))
      changes.push(i);
  return changes;
}
// v23 offset, v22 offset, setting width
const migration = [
  [0x2a000, 0x2a000, 1], // renderer
  [0x3c000, 0x42000, 1], // maximum_brightness
  [0x40000, 0x3e000, 1], // base_brightness
  [0x3e000, 0x26000, 1], // legacy_default_flag
  [0x26000, 0x40000, 2], // pixel_color_order
  [0x28000, 0x2c000, 1], // spine_map
  [0x32000, 0x1c000, 2], // spine_count
  [0x38000, 0x24000, 4], // pilot_color
  [0x44000, 0x32000, 1], // runtime_animation_flag
  [0x2e000, 0x22000, 1], // gif_index
  [0x2c000, 0x28000, 4], // gif_forced_delay
  [0x22000, 0x30000, 4], // animation_frame_interval_us
  [0x34000, 0x20000, 1], // render_from_sd
  [0x3a000, 0x3c000, 2], // gif_post_blank
  [0x24000, 0x3a000, 1], // system_channel
  [0x42000, 0x34000, 1], // animations_disabled
  [0x30000, 0x36000, 1], // sd_disabled
  [0x36000, 0x38000, 1], // settings_initialized
  [0x20000, 0x1e000, 1], // system_initialized
  [0x1e000, 0x44000, 1], // legacy_unused_flag
];

export function recoveryPlan(backup, current, target) {
  check(equal(current.row, backup.row), "User row mismatch.");
  const allowed = plan(backup.before, target);
  const remaining = plan(current.before, target);
  check(
    remaining.every((x) => allowed.includes(x)),
    "Changes outside the installation region.",
  );
  const boundary = allowed.findIndex((x) => remaining.includes(x));
  for (let i = boundary + 1; i < allowed.length && boundary >= 0; i++) {
    const a = allowed[i];
    check(
      equal(
        current.before.slice(a, a + 8192),
        backup.before.slice(a, a + 8192),
      ),
      "Unexpected partial image.",
    );
  }
  return remaining;
}

// Both snapshots must come from this controller. Legacy files lack a chip ID.
export async function restorePlan(display, current, stock) {
  const type = await identify(stock.before);
  check(
    ["Stock v22", "Stock v23"].includes(type),
    "Select the original stock v22 or v23 backup.",
  );
  check(
    ["Display", "Display paired", "Display 0.1"].includes(
      await identify(display.before),
    ),
    "Select the Display snapshot saved immediately before this restore.",
  );
  check(
    stock.row.length === 512 &&
      equal(display.row, stock.row) &&
      equal(current.row, stock.row),
    "User row mismatch. Check the board and both backup files.",
  );
  const remaining = recoveryPlan(display, current, stock.before);
  if (remaining.length) {
    const a = remaining[0];
    const live = current.before.subarray(a, a + block);
    if (!equal(live, display.before.subarray(a, a + block))) {
      // A block is erased first, then programmed in ascending 512-byte pages.
      // Permit a torn page only if all subsequent pages are still erased.
      let i = 0;
      while (i < block && live[i] === stock.before[a + i]) i++;
      const end = (Math.floor(i / 512) + 1) * 512;
      check(
        live
          .subarray(0, end)
          .every((v, j) => (v & stock.before[a + j]) === stock.before[a + j]) &&
          live.subarray(end).every((v) => v === 255),
        "Unexpected partial restore block.",
      );
    }
  }
  return { type, remaining };
}
