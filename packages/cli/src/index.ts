// oxlint-disable-next-line import/no-unassigned-import -- SHASEO(environment): map SHASEO_* onto PASEO_* first.
import "@getpaseo/protocol/shaseo/apply-environment";
import { runCli } from "./run.js";

const exitCode = await runCli(process.argv.slice(2), {
  nodeArgv: [process.argv[0] ?? "node", process.argv[1] ?? "shaseo"] /* SHASEO(identity) */,
});
process.exitCode = exitCode;
