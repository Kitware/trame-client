import { describe, expect, it } from "vitest";
import { Encoder } from "@msgpack/msgpack";
import SessionFactory from "@kitware/wslink/src/WebsocketConnection/session";
import { generateChunks } from "@kitware/wslink/src/WebsocketConnection/chunking";
import { SharedState } from "../src/core/trame/state";

const STATE_TOPIC = "trame.state.topic";
const BIG_PAYLOAD_SIZE = 4 * 1024 * 1024;

/**
 * What a browser hands to `onmessage`: a Blob, whose `arrayBuffer()` takes
 * longer the bigger it is. Made deterministic here so the big message is always
 * read after the small one that follows it, unless the session serializes them.
 */
function asSlowBlob(bytes) {
  return {
    slice(start, end) {
      const part = bytes.slice(start, end);
      return {
        async arrayBuffer() {
          const delay = Math.floor(part.byteLength / (100 * 1024));
          await new Promise((resolve) => setTimeout(resolve, delay));
          return part.buffer;
        },
      };
    },
  };
}

/** Encode a server message into the chunks wslink would send over the wire */
function toEvents(message) {
  const packed = new Encoder().encode(message);
  return [...generateChunks(packed, 0)].map((chunk) => ({
    data: asSlowBlob(chunk),
  }));
}

/** Deliver server messages one after the other, as a websocket would */
function receive(session, ...messages) {
  const processed = [];
  messages.forEach((message) => {
    toEvents(message).forEach((event) => {
      processed.push(session.onmessage(event));
    });
  });
  return Promise.all(processed);
}

async function createConnectedSession() {
  const sent = [];
  const ws = { readyState: 1, send: (chunk) => sent.push(chunk) };
  const session = SessionFactory.newInstance({ ws });

  const hello = session.onconnect();
  await receive(session, {
    wslink: "1.0",
    id: "system:c0:0",
    result: { clientID: "c1" },
  });
  await hello;

  return { session, sent };
}

/** Bare minimum of a vtkWSLinkClient for SharedState, over a real session */
function createClient(session) {
  const remote = {
    Trame: {
      getState: () => session.call("trame.state.get"),
      subscribeToStateUpdate: (callback) =>
        session.subscribe(STATE_TOPIC, callback),
      unsubscribe: (subscription) => session.unsubscribe(subscription),
    },
  };
  return {
    getRemote: () => remote,
    isConnected: () => true,
    isBusy: () => false,
  };
}

describe("websocket message ordering", () => {
  it("applies a state update published right after a big initial state", async () => {
    const { session } = await createConnectedSession();
    const state = new SharedState(createClient(session));
    const loaded = state.loadState();

    // The server answers getState with a big state, then publishes a change
    // made right after. Reading the big message takes longer, but it must not
    // land after the update and roll the state back.
    await receive(
      session,
      {
        wslink: "1.0",
        id: "rpc:c1:0",
        result: {
          name: "big-state",
          state: {
            trame__client_only: [],
            counter: 1,
            big: new Uint8Array(BIG_PAYLOAD_SIZE),
          },
        },
      },
      {
        wslink: "1.0",
        id: `publish:${STATE_TOPIC}:0`,
        result: { counter: 2 },
      },
    );
    await loaded;

    expect(state.name).toBe("big-state");
    expect(state.get("big").byteLength).toBe(BIG_PAYLOAD_SIZE);
    expect(state.get("counter")).toBe(2);
  });

  it("keeps delivering messages after one fails to be read", async () => {
    const { session } = await createConnectedSession();
    const received = [];
    session.subscribe(STATE_TOPIC, ([value]) => received.push(value));

    const broken = session.onmessage({
      data: {
        slice() {
          return {
            arrayBuffer: () => Promise.reject(new Error("unreadable")),
          };
        },
      },
    });
    await expect(broken).rejects.toThrow("unreadable");

    await receive(session, {
      wslink: "1.0",
      id: `publish:${STATE_TOPIC}:1`,
      result: { counter: 3 },
    });

    expect(received).toEqual([{ counter: 3 }]);
  });
});
