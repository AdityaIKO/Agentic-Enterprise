/** Imported first by the setup commands: patience on slow networks, and the data file named in webapp/.env is the one they work on, like KCMAS itself. Other lines are not taken over. */
import { envFile } from "../src/lib/content/envfile";
import { patient } from "../src/lib/reach";
const file = envFile().DATA_FILE; if (file && !process.env.DATA_FILE) process.env.DATA_FILE = file;
patient();
