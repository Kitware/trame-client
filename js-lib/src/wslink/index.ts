import SmartConnect from "@kitware/wslink/src/SmartConnect";
import vtkWSLinkClient from "@kitware/wslink/src/WsLinkClient";

import vtkURLExtract from "../URLExtract";
import type { TrameConnectConfig } from "../trame";

import protocols from "./protocols";

vtkWSLinkClient.setSmartConnectClass(SmartConnect);

const WS_PROTOCOL: Record<string, string> = {
  "http:": "ws:",
  "https:": "wss:",
  "ws:": "ws:",
  "wss:": "wss:",
};

const NOT_BUSY_LIST: string[] = [
  // *
  "unsubscribe",
  // SyncView
  "subscribeToViewChange",
  // Trame
  "subscribeToStateUpdate",
  "subscribeToActions",
  "subscribeToViewChange",
];

// The apps remove "secret" from the URL once the config is generated (to keep
// it out of the history/address bar), so it is also kept in sessionStorage
// for the lifetime of the tab. That way a page reload can still authenticate.
function secretStorageKey(): string {
  return `trame.secret:${window.location.pathname}`;
}

function withSecret(config: TrameConnectConfig): TrameConnectConfig {
  const output = { ...config };
  const urlSecret = new URLSearchParams(window.location.search).get("secret");
  try {
    if (urlSecret !== null) {
      window.sessionStorage.setItem(secretStorageKey(), urlSecret);
    } else if (output.secret === undefined) {
      const storedSecret = window.sessionStorage.getItem(secretStorageKey());
      if (storedSecret !== null) {
        output.secret = storedSecret;
      }
    }
  } catch {
    // sessionStorage can be unavailable (sandboxed iframe, privacy settings)
  }
  if (urlSecret !== null) {
    // Keep it as a string as URL parsing may convert it (e.g. "1234" => 1234)
    output.secret = urlSecret;
  }
  return output;
}

function configDecorator(config: TrameConnectConfig): TrameConnectConfig {
  const outputConfig = { ...config };

  // Process sessionURL
  if (outputConfig.sessionURL) {
    let sessionURL = outputConfig.sessionURL.toLowerCase();
    const httpURL = window.location;

    // handle protocol mapping http(s) => ws(s)
    if (sessionURL.includes("use_")) {
      const wsURL = new URL(sessionURL);
      wsURL.protocol = WS_PROTOCOL[httpURL.protocol];
      sessionURL = wsURL.toString();
    }

    // handle variable replacement
    const use_mapping: Record<string, string> = {
      use_hostname: httpURL.hostname,
      use_host: httpURL.host,
    };
    for (const [key, value] of Object.entries(use_mapping)) {
      sessionURL = sessionURL.replaceAll(key, value);
    }

    // update config
    outputConfig.sessionURL = sessionURL;
  }

  // Extract app-name from html
  outputConfig.application =
    document.documentElement.dataset.appName || outputConfig.application;

  const sessionManagerURL =
    document.documentElement.dataset.sessionManagerUrl ||
    outputConfig.sessionManagerURL;
  if (sessionManagerURL) {
    outputConfig.sessionManagerURL = sessionManagerURL;
  }

  // Process arguments from URL
  if (outputConfig.useUrl) {
    return withSecret({
      ...outputConfig,
      ...vtkURLExtract.extractURLParameters(),
    });
  }
  return outputConfig;
}

/**
 * Instantiate WSLinkClient with trame protocols
 */
function createClient() {
  return vtkWSLinkClient.newInstance({
    protocols,
    configDecorator,
    notBusyList: NOT_BUSY_LIST,
  });
}

export default {
  configDecorator,
  createClient,
};
