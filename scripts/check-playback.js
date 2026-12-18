// Read-only test on the paired Mac. Run while a saved loop is playing.
import { request } from "../agent/controller.js";
import { setTimeout as wait } from "node:timers/promises";
const seconds = Number(process.argv[2] ?? 60);
if (!Number.isFinite(seconds) || seconds < 5 || seconds > 3600)
  throw Error("Specify a duration between 5 and 3600 seconds.");
if (!(await request("status?fresh=1")).quick)
  throw Error("Start a saved Studio loop first.");
const a = await request("stats");
if (!Number.isFinite(a.wallIntervals))
  throw Error("Timing counters unavailable.");
await wait(seconds * 1000);
const b = await request("stats");
const diff = (key) => b[key] - a[key];
const n = diff("wallIntervals"),
  fps = (1000 * n) / diff("wallMs");
const result = {
  seconds: diff("wallMs") / 1000,
  fps,
  intervals: n,
  acknowledgments: diff("acks"),
  gapsOver65ms: diff("wallOver65"),
  skips: diff("skips"),
  errors: diff("errors"),
  cumulativeP99ms: b.wallP99,
  cumulativeMaxMs: b.wallMax,
};
console.log(JSON.stringify(result, null, 2));
if (
  !(await request("status?fresh=1")).quick ||
  !b.live ||
  !(n > 0) ||
  !(Math.abs(fps - 25) < 0.2) ||
  result.seconds < seconds * 0.98 ||
  Math.abs(n - result.acknowledgments) > 1 ||
  result.gapsOver65ms ||
  result.skips ||
  result.errors
)
  process.exitCode = 1;
