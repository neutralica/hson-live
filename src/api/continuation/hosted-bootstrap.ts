import { start_browser_hosted_document } from "./continue-hosted-document.js";
import { ignite_hosted_document } from "./hosted-bootstrap.common.js";

ignite_hosted_document(import.meta.url, start_browser_hosted_document);
