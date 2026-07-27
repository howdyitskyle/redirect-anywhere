import { readFileSync } from "node:fs";
import { Script, createContext } from "node:vm";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

function readSource(file) {
  return readFileSync(join(ROOT, file), "utf-8");
}

function mockElement() {
  return {
    textContent: "",
    style: {},
    checked: false,
    value: "",
    innerHTML: "",
    className: "",
    dataset: {},
    addEventListener() {},
    click() {},
    appendChild() {},
    querySelectorAll() {
      return [];
    },
  };
}

export function extractFromPopup() {
  const code = readSource("popup.js");

  const ctx = createContext({
    console,
    URL,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Math,
    Date,
    JSON,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    window: {
      matchMedia() {
        return { matches: false, addEventListener() {} };
      },
    },
    document: {
      documentElement: { setAttribute() {} },
      getElementById() {
        return mockElement();
      },
      createElement() {
        return mockElement();
      },
    },
    chrome: {
      runtime: { sendMessage() {} },
    },
  });

  const wrapped = `(function() {
    ${code}
    return { cleanDomain, isValidDomain, validateImportedRules };
  })()`;

  const script = new Script(wrapped);
  return script.runInContext(ctx);
}

export function extractFromBackground() {
  const code = readSource("background.js");

  const storage = {};

  const ctx = createContext({
    console,
    URL,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Math,
    Date,
    JSON,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    storage,
    chrome: {
      runtime: {
        onMessage: { addListener() {} },
        onInstalled: { addListener() {} },
      },
      tabs: {},
      webNavigation: {
        onCommitted: { addListener() {} },
      },
      declarativeNetRequest: {
        async updateDynamicRules() {},
      },
      action: {
        setIcon() {},
      },
      storage: {
        local: {
          async get(defaults) {
            return { ...defaults, ...storage };
          },
          async set(data) {
            Object.assign(storage, data);
          },
        },
      },
    },
  });

  const wrapped = `(function() {
    ${code}
    return {
      getRedirectTarget,
      makeDnrRule,
      importRules,
      _seedStorage(data) {
        for (const [k, v] of Object.entries(data)) {
          storage[k] = JSON.parse(JSON.stringify(v));
        }
      },
    };
  })()`;

  const script = new Script(wrapped);
  return script.runInContext(ctx);
}
