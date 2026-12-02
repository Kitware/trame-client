import { afterEach, beforeEach, describe, expect, it } from "vitest";
import wslink from "../src/wslink";

const { configDecorator } = wslink;

function visit(url: string) {
  window.history.replaceState({}, "", url);
}

describe("configDecorator() secret handling", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  afterEach(() => {
    visit("/");
  });

  it("reads the secret from the URL as a string", () => {
    visit("/app/index.html?secret=1234&ui=main");
    const config = configDecorator({ useUrl: true });
    expect(config.secret).toBe("1234");
    expect(config.ui).toBe("main");
  });

  it("decodes the secret like the server encodes it", () => {
    visit("/app/index.html?secret=a+b%26c");
    expect(configDecorator({ useUrl: true }).secret).toBe("a b&c");
  });

  it("restores the secret after it got removed from the URL", () => {
    visit("/app/index.html?secret=my-token");
    configDecorator({ useUrl: true });

    // URL cleaned by the app, then page reloaded
    visit("/app/index.html");
    expect(configDecorator({ useUrl: true }).secret).toBe("my-token");
  });

  it("keeps secrets of different apps apart", () => {
    visit("/app-a/index.html?secret=token-a");
    configDecorator({ useUrl: true });

    visit("/app-b/index.html");
    expect(configDecorator({ useUrl: true }).secret).toBeUndefined();
  });

  it("prefers a newer URL secret over the stored one", () => {
    visit("/app/index.html?secret=old");
    configDecorator({ useUrl: true });

    visit("/app/index.html?secret=new");
    expect(configDecorator({ useUrl: true }).secret).toBe("new");

    visit("/app/index.html");
    expect(configDecorator({ useUrl: true }).secret).toBe("new");
  });

  it("does not override a secret provided by the caller", () => {
    visit("/app/index.html?secret=my-token");
    configDecorator({ useUrl: true });

    visit("/app/index.html");
    expect(configDecorator({ useUrl: true, secret: "explicit" }).secret).toBe(
      "explicit",
    );
  });

  it("ignores the URL and storage when useUrl is not set", () => {
    visit("/app/index.html?secret=my-token");
    expect(configDecorator({}).secret).toBeUndefined();
  });
});
