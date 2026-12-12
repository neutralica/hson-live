import {bootstrap} from "./browser-hosted.js";
import {openCanonical} from "../../livemap/closed/canonical-receiver.js";
bootstrap("canonical",import.meta.url,openCanonical);
