// Side-effect entry: import this first in a Node entry point so SHASEO_* settings
// are visible as PASEO_* before any Paseo module reads the environment.
import { applyShaseoEnvironment } from "./environment.js";

applyShaseoEnvironment(process.env);
